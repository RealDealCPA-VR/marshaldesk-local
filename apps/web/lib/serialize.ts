import "server-only"
import type {
  AgentTurn as DbAgentTurn,
  Conversation as DbConversation,
  Member as DbMember,
  Message as DbMessage,
  Source as DbSource,
  Visitor as DbVisitor,
  Workspace as DbWorkspace,
} from "@marshaldesk/db"
import type {
  AgentTurn,
  ConversationSummary,
  Message,
  Source,
  Visitor,
  WidgetConfig,
  Workspace,
} from "@marshaldesk/shared"
import type { WireMessage } from "@marshaldesk/shared/realtime"
import { BUCKETS, publicObjectUrl } from "@marshaldesk/shared/storage"

export function avatarUrl(key: string | null | undefined) {
  return key ? publicObjectUrl(BUCKETS.avatars, key) : null
}

const DEFAULTS = { agentName: "Agent", greeting: "Hi there. Ask us anything.", color: "#18181b" }

export function toWorkspace(
  ws: DbWorkspace,
  readySourceCount: number,
  testedAgent = false,
): Workspace {
  return {
    id: ws.id,
    name: ws.name,
    agentName: ws.agentName,
    greeting: ws.greeting,
    color: ws.color,
    position: ws.position,
    agentEnabled: ws.agentEnabled,
    allowedDomains: ws.allowedDomains,
    agentAvatarUrl: avatarUrl(ws.agentAvatarKey),
    suggestedQuestions: ws.suggestedQuestions,
    snippetInstalledAt: ws.snippetInstalledAt,
    readySourceCount,
    agentActive: ws.agentEnabled && readySourceCount > 0,
    setup: {
      hasReadySource: readySourceCount > 0,
      customized:
        ws.agentName !== DEFAULTS.agentName ||
        ws.greeting !== DEFAULTS.greeting ||
        ws.color !== DEFAULTS.color ||
        ws.agentAvatarKey !== null,
      testedAgent,
      installed: ws.snippetInstalledAt !== null,
      dismissed: ws.checklistDismissedAt !== null,
    },
  }
}

export function toWidgetConfig(ws: DbWorkspace, readySourceCount: number): WidgetConfig {
  const agentActive = ws.agentEnabled && readySourceCount > 0
  return {
    workspaceId: ws.id,
    name: ws.name,
    agentName: ws.agentName,
    greeting: ws.greeting,
    color: ws.color,
    position: ws.position,
    agentAvatarUrl: avatarUrl(ws.agentAvatarKey),
    agentActive,
    suggestedQuestions: agentActive ? ws.suggestedQuestions : [],
  }
}

type MessageWithMember = DbMessage & { member?: Pick<DbMember, "name"> | null }

export function toMessage(m: MessageWithMember, agentName?: string): Message {
  return {
    id: m.id,
    conversationId: m.conversationId,
    role: m.role,
    kind: m.kind,
    body: m.body,
    authorName:
      m.role === "member"
        ? (m.member?.name ?? null)
        : m.role === "agent"
          ? (agentName ?? null)
          : null,
    createdAt: m.createdAt,
  }
}

export function toWire(m: Message): WireMessage {
  return { ...m, createdAt: m.createdAt.toISOString() }
}

export function toVisitor(v: DbVisitor): Visitor {
  return {
    id: v.id,
    country: v.country,
    region: v.region,
    city: v.city,
    timezone: v.timezone,
    language: v.language,
    browser: v.browser,
    os: v.os,
    device: v.device,
    currentPage: v.currentPage,
    createdAt: v.createdAt,
    lastSeenAt: v.lastSeenAt,
  }
}

export function toConversationSummary(
  c: DbConversation & { visitor: DbVisitor; messages?: MessageWithMember[] },
  agentName?: string,
): ConversationSummary {
  const last = c.messages?.[0]
  return {
    id: c.id,
    state: c.state,
    handoffReason: c.handoffReason,
    lastMessageAt: c.lastMessageAt,
    unreadCount: c.unreadCount,
    createdAt: c.createdAt,
    visitor: toVisitor(c.visitor),
    lastMessage: last ? toMessage(last, agentName) : null,
  }
}

export function toSource(s: DbSource): Source {
  return {
    id: s.id,
    title: s.title,
    type: s.type,
    status: s.status,
    sizeBytes: s.sizeBytes,
    chunkCount: s.chunkCount,
    error: s.error,
    hasReadyVersion: s.readyRevision != null,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  }
}

export function toAgentTurn(t: DbAgentTurn): AgentTurn {
  return {
    id: t.id,
    visitorMessageId: t.visitorMessageId,
    agentMessageId: t.agentMessageId,
    classification: t.classification,
    language: t.language,
    outcome: t.outcome,
    handoffReason: t.handoffReason,
    topSimilarity: t.topSimilarity,
    retrievalQuery: t.retrievalQuery,
    sources: Array.isArray(t.sources) ? (t.sources as AgentTurn["sources"]) : [],
    models: (t.models ?? {}) as Record<string, string>,
    timings: (t.timings ?? {}) as Record<string, number>,
    error: t.error,
    createdAt: t.createdAt,
  }
}
