import "server-only"
import { db, type Conversation, type ConversationState, type MessageKind } from "@marshaldesk/db"
import { publish } from "@marshaldesk/shared/publish"
import { notifyVisitorActivity, type AlertKind } from "./notify"
import { toMessage, toWire } from "./serialize"

// Conversation state is one field: ai, waiting, human, closed.
//   agent cannot answer / visitor asks for a person  -> waiting (the agent stops)
//   owner replies                                    -> human
//   owner hands back                                 -> ai
//   idle 24 hours (jobs service)                     -> closed
//   knowledge base empty or agent off                -> first message starts waiting
// Save to Postgres first, then publish.

export async function emitConversation(c: Conversation) {
  const event = {
    type: "conversation.updated" as const,
    conversationId: c.id,
    state: c.state,
    lastMessageAt: c.lastMessageAt.toISOString(),
    unreadCount: c.unreadCount,
  }
  await Promise.all([
    publish("conversation", c.id, event),
    publish("workspace", c.workspaceId, event),
  ])
}

export async function emitMessage(
  workspaceId: string,
  message: Parameters<typeof toMessage>[0],
  agentName?: string,
  streamId?: string,
) {
  const wire = toWire(toMessage(message, agentName))
  const event = {
    type: "message.created" as const,
    conversationId: message.conversationId,
    message: wire,
    streamId,
  }
  await Promise.all([
    publish("conversation", message.conversationId, event),
    publish("workspace", workspaceId, event),
  ])
}

export async function readySourceCount(workspaceId: string) {
  return db.source.count({ where: { workspaceId, readyRevision: { not: null } } })
}

export async function isAgentActive(workspace: { id: string; agentEnabled: boolean }) {
  return workspace.agentEnabled && (await readySourceCount(workspace.id)) > 0
}

export async function findOpenConversation(workspaceId: string, visitorId: string) {
  return db.conversation.findFirst({
    where: { workspaceId, visitorId, state: { not: "closed" } },
    orderBy: { createdAt: "desc" },
  })
}

/** One open conversation per visitor. A message after close starts a new one. */
export async function addVisitorMessage(args: {
  workspace: { id: string; agentEnabled: boolean }
  visitorId: string
  body: string
}) {
  const agentActive = await isAgentActive(args.workspace)
  let conversation = await findOpenConversation(args.workspace.id, args.visitorId)
  let created = false
  if (!conversation) {
    conversation = await db.conversation.create({
      data: {
        workspaceId: args.workspace.id,
        visitorId: args.visitorId,
        state: agentActive ? "ai" : "waiting",
        handoffReason: agentActive ? null : "agent_off",
      },
    })
    created = true
  }

  const message = await db.message.create({
    data: {
      workspaceId: args.workspace.id,
      conversationId: conversation.id,
      role: "visitor",
      body: args.body,
    },
  })

  // The agent went quiet mid-conversation (switched off, or every source deleted): wait for a person.
  const previousState = conversation.state
  const nextState: ConversationState =
    conversation.state === "ai" && !agentActive ? "waiting" : conversation.state
  conversation = await db.conversation.update({
    where: { id: conversation.id },
    data: {
      lastMessageAt: message.createdAt,
      unreadCount: { increment: 1 },
      state: nextState,
      ...(nextState !== conversation.state ? { handoffReason: "agent_off" } : {}),
    },
  })

  if (created)
    await publish("workspace", args.workspace.id, {
      type: "conversation.created",
      conversationId: conversation.id,
    })
  await emitMessage(args.workspace.id, message)
  await emitConversation(conversation)

  // Email the team. Runs in the background; the visitor's message is already saved and delivered.
  const alert: AlertKind | null =
    created && conversation.state === "ai"
      ? "new_conversation"
      : conversation.state === "waiting" && (created || previousState === "ai")
        ? "handoff"
        : !created && (conversation.state === "waiting" || conversation.state === "human")
          ? "visitor_reply"
          : null
  if (alert) {
    void notifyVisitorActivity({
      conversationId: conversation.id,
      kind: alert,
      messageBody: message.body,
    })
  }
  return { conversation, message }
}

async function addSystemMessage(conversation: Conversation, kind: MessageKind) {
  const message = await db.message.create({
    data: {
      workspaceId: conversation.workspaceId,
      conversationId: conversation.id,
      role: "system",
      kind,
    },
  })
  await emitMessage(conversation.workspaceId, message)
  return message
}

/** Hand off to a person. The notice is fixed UI copy, never a sentence the model writes. */
export async function handoff(conversationId: string, reason: string) {
  // Only an AI conversation hands off. Waiting or human already has a person on it.
  const updated = await db.conversation.updateMany({
    where: { id: conversationId, state: "ai" },
    data: { state: "waiting", handoffReason: reason },
  })
  const conversation = await db.conversation.findUniqueOrThrow({ where: { id: conversationId } })
  if (updated.count > 0) {
    await addSystemMessage(conversation, "handoff")
    await emitConversation(conversation)
    void notifyVisitorActivity({ conversationId, kind: "handoff" })
  }
  return conversation
}

export async function memberReply(args: {
  conversationId: string
  workspaceId: string
  memberId: string
  body: string
}) {
  const conversation = await db.conversation.findFirst({
    where: { id: args.conversationId, workspaceId: args.workspaceId },
  })
  if (!conversation) return null
  if (conversation.state === "closed") throw new Error("CONVERSATION_CLOSED")
  const message = await db.message.create({
    data: {
      workspaceId: args.workspaceId,
      conversationId: conversation.id,
      role: "member",
      memberId: args.memberId,
      body: args.body,
    },
    include: { member: { select: { name: true } } },
  })
  // Owner replies during an AI conversation: the agent stops.
  const updated = await db.conversation.update({
    where: { id: conversation.id },
    data: { state: "human", lastMessageAt: message.createdAt, unreadCount: 0 },
  })
  await emitMessage(args.workspaceId, message)
  await emitConversation(updated)
  return message
}

export async function handBack(conversationId: string, workspaceId: string) {
  const conversation = await db.conversation.findFirst({
    where: { id: conversationId, workspaceId },
  })
  if (!conversation) return null
  if (conversation.state === "ai" || conversation.state === "closed") return conversation
  const updated = await db.conversation.update({
    where: { id: conversationId },
    data: { state: "ai", handoffReason: null },
  })
  await addSystemMessage(updated, "handed_back")
  await emitConversation(updated)
  return updated
}

export async function closeConversation(conversationId: string, workspaceId: string) {
  const conversation = await db.conversation.findFirst({
    where: { id: conversationId, workspaceId },
  })
  if (!conversation) return null
  if (conversation.state === "closed") return conversation
  const updated = await db.conversation.update({
    where: { id: conversationId },
    data: { state: "closed", closedAt: new Date(), unreadCount: 0 },
  })
  await addSystemMessage(updated, "closed")
  await emitConversation(updated)
  return updated
}

/** "Talk to a person" before the first message: open a conversation that is already waiting. */
export async function startWaitingConversation(workspaceId: string, visitorId: string) {
  const conversation = await db.conversation.create({
    data: { workspaceId, visitorId, state: "waiting", handoffReason: "visitor_requested" },
  })
  void notifyVisitorActivity({
    conversationId: conversation.id,
    kind: "handoff",
    messageBody: "(Asked to talk to a person before writing a message.)",
  })
  await publish("workspace", workspaceId, {
    type: "conversation.created",
    conversationId: conversation.id,
  })
  await addSystemMessage(conversation, "handoff")
  await emitConversation(conversation)
  return conversation
}
