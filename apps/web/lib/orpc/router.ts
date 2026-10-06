import "server-only"
import { randomUUID } from "node:crypto"
import { db } from "@marshaldesk/db"
import {
  AVATAR_CONTENT_TYPES,
  AVATAR_MAX_BYTES,
  KNOWLEDGE_EXTENSIONS,
  KNOWLEDGE_MAX_BYTES,
} from "@marshaldesk/shared"
import { contract } from "@marshaldesk/shared/contract"
import { emailProvider } from "@marshaldesk/shared/mail"
import { publish } from "@marshaldesk/shared/publish"
import { roomName } from "@marshaldesk/shared/realtime"
import { BUCKETS, deleteObject, headObject, presignPut } from "@marshaldesk/shared/storage"
import { signRealtimeToken, signVisitorToken, verifyVisitorToken } from "@marshaldesk/shared/tokens"
import { implement, ORPCError } from "@orpc/server"
import { after } from "next/server"
import { runAgentTurn } from "../agent"
import { auth } from "../auth"
import {
  addVisitorMessage,
  closeConversation,
  emitConversation,
  findOpenConversation,
  handBack,
  handoff,
  memberReply,
  readySourceCount,
  startWaitingConversation,
} from "../conversations"
import { hostOf, isHostAllowed, isLocalHost } from "../domains"
import { publicUrl, realtimePublicUrl } from "../env"
import { escapeHtml, layout, sendMail } from "../mail"
import {
  acceptInvitation,
  hashToken,
  INVITE_TTL_MS,
  invitationStatus,
  inviteUrl,
  newToken,
  sendInviteEmail,
  toInvitation,
} from "../team"
import { systemStatus } from "../system-status"
import { callJobs } from "../jobs"
import {
  avatarUrl,
  toAgentTurn,
  toConversationSummary,
  toMessage,
  toSource,
  toWidgetConfig,
  toWorkspace,
} from "../serialize"
import { deviceFromUserAgent, geoFromHeaders, primaryLanguage } from "../visitor-meta"

export type BaseContext = { headers: Headers; origin: string }

const os = implement(contract).$context<BaseContext>()

// ---------- Middlewares. workspaceId comes from the session or the visitor token, never the body. ----------

const withUser = os.middleware(async ({ context, next }) => {
  const session = await auth.api.getSession({ headers: context.headers })
  if (!session) throw new ORPCError("UNAUTHORIZED")
  return next({ context: { user: session.user } })
})

const withMember = os.middleware(async ({ context, next }) => {
  const session = await auth.api.getSession({ headers: context.headers })
  if (!session) throw new ORPCError("UNAUTHORIZED")
  const member = await db.member.findUnique({
    where: { userId: session.user.id },
    include: { workspace: true },
  })
  if (!member) throw new ORPCError("PRECONDITION_FAILED", { message: "Create a workspace first." })
  return next({ context: { user: session.user, member, workspace: member.workspace } })
})

const withVisitor = os.middleware(async ({ context, next }) => {
  const token = context.headers.get("authorization")?.replace(/^Bearer\s+/i, "")
  const claims = token ? await verifyVisitorToken(token) : null
  if (!claims) throw new ORPCError("UNAUTHORIZED")
  const visitor = await db.visitor.findFirst({
    where: { id: claims.visitorId, workspaceId: claims.workspaceId },
    include: { workspace: true },
  })
  if (!visitor) throw new ORPCError("UNAUTHORIZED")
  return next({ context: { visitor, workspace: visitor.workspace } })
})

const userOs = os.use(withUser)
const memberOs = os.use(withMember)
const visitorOs = os.use(withVisitor)

async function workspaceView(workspaceId: string) {
  const [ws, ready, answered] = await Promise.all([
    db.workspace.findUniqueOrThrow({ where: { id: workspaceId } }),
    readySourceCount(workspaceId),
    db.agentTurn.findFirst({ where: { workspaceId, outcome: "answered" }, select: { id: true } }),
  ])
  return toWorkspace(ws, ready, answered !== null)
}

async function ticket(
  room: ReturnType<typeof roomName>,
  role: "member" | "visitor",
  sub: string,
  origin: string,
) {
  const [kind, id] = room.split(":") as [string, string]
  return {
    url: `${realtimePublicUrl(origin)}/parties/${kind}/${id}`,
    token: await signRealtimeToken({ room, role, sub }),
  }
}

function safeFilename(name: string) {
  return (
    name
      .replace(/[^\w.\- ]+/g, "_")
      .replace(/\s+/g, "-")
      .slice(-120) || "file"
  )
}

// ---------- Member procedures ----------

async function meView(user: { id: string; name: string; email: string; image?: string | null }) {
  const member = await db.member.findUnique({ where: { userId: user.id } })
  return {
    id: user.id,
    name: member?.name ?? user.name,
    email: user.email,
    imageUrl: avatarUrl(member?.avatarKey) ?? user.image ?? null,
    workspaceId: member?.workspaceId ?? null,
    role: member?.role ?? null,
    emailNotifications: member?.emailNotifications ?? null,
  }
}

const me = {
  get: userOs.me.get.handler(({ context }) => meView(context.user)),

  update: memberOs.me.update.handler(async ({ context, input }) => {
    await db.member.update({
      where: { id: context.member.id },
      data: {
        ...(input.name ? { name: input.name } : {}),
        ...(input.emailNotifications ? { emailNotifications: input.emailNotifications } : {}),
      },
    })
    return meView(context.user)
  }),

  sendTestEmail: memberOs.me.sendTestEmail.handler(async ({ context }) => {
    const provider = emailProvider()
    try {
      await sendMail({
        to: context.user.email,
        subject: "Test: a visitor is waiting for you",
        text: `This is a test of MarshalDesk email alerts for ${context.workspace.name}. When a visitor writes, an email like this links straight to the conversation.\n\n${publicUrl()}/dashboard/inbox`,
        html: layout({
          title: "Test: a visitor is waiting for you",
          body: `<p>This is a test of MarshalDesk email alerts for <strong>${escapeHtml(context.workspace.name)}</strong>. When a visitor writes, an email like this links straight to the conversation.</p>`,
          action: { label: "Open the inbox", url: `${publicUrl()}/dashboard/inbox` },
        }),
      })
    } catch (err) {
      throw new ORPCError("BAD_GATEWAY", {
        message: `Email could not be sent: ${(err as Error).message}`,
      })
    }
    return { to: context.user.email, provider: provider.kind === "resend" ? "Resend" : "SMTP" }
  }),
}

// ---------- Team ----------

const withOwner = os.middleware(async ({ context, next }) => {
  const session = await auth.api.getSession({ headers: context.headers })
  if (!session) throw new ORPCError("UNAUTHORIZED")
  const member = await db.member.findUnique({
    where: { userId: session.user.id },
    include: { workspace: true },
  })
  if (!member) throw new ORPCError("PRECONDITION_FAILED", { message: "Create a workspace first." })
  if (member.role !== "owner") {
    throw new ORPCError("FORBIDDEN", { message: "Only owners can manage the team." })
  }
  return next({ context: { user: session.user, member, workspace: member.workspace } })
})
const ownerOs = os.use(withOwner)

async function ownerCount(workspaceId: string) {
  return db.member.count({ where: { workspaceId, role: "owner" } })
}

async function issueInvite(args: {
  workspace: { id: string; name: string }
  inviter: { id: string; name: string }
  email: string
  role: "owner" | "member"
  existingId?: string
}) {
  const { token, tokenHash } = newToken()
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS)
  const invitation = args.existingId
    ? await db.invitation.update({
        where: { id: args.existingId },
        data: {
          tokenHash,
          expiresAt,
          role: args.role,
          invitedById: args.inviter.id,
          revokedAt: null,
        },
        include: { invitedBy: { select: { name: true } } },
      })
    : await db.invitation.create({
        data: {
          workspaceId: args.workspace.id,
          email: args.email,
          role: args.role,
          tokenHash,
          expiresAt,
          invitedById: args.inviter.id,
        },
        include: { invitedBy: { select: { name: true } } },
      })
  const url = inviteUrl(token)
  const emailError = await sendInviteEmail({
    to: args.email,
    workspaceName: args.workspace.name,
    inviterName: args.inviter.name,
    role: args.role,
    url,
  })
  return {
    invitation: toInvitation(invitation),
    inviteUrl: url,
    emailed: emailError === null,
    emailError,
  }
}

const team = {
  list: memberOs.team.list.handler(async ({ context }) => {
    const [members, invites] = await Promise.all([
      db.member.findMany({
        where: { workspaceId: context.workspace.id },
        include: { user: { select: { email: true, image: true } } },
        orderBy: [{ role: "asc" }, { createdAt: "asc" }],
      }),
      db.invitation.findMany({
        where: { workspaceId: context.workspace.id, acceptedAt: null, revokedAt: null },
        include: { invitedBy: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
      }),
    ])
    return {
      members: members.map((m) => ({
        id: m.id,
        name: m.name,
        email: m.user.email,
        role: m.role,
        imageUrl: avatarUrl(m.avatarKey) ?? m.user.image ?? null,
        isYou: m.id === context.member.id,
        createdAt: m.createdAt,
      })),
      invitations: invites.map(toInvitation),
      canManage: context.member.role === "owner",
    }
  }),

  invite: ownerOs.team.invite.handler(async ({ context, input }) => {
    const email = input.email.toLowerCase()
    const user = await db.user.findUnique({ where: { email }, include: { member: true } })
    if (user?.member?.workspaceId === context.workspace.id) {
      throw new ORPCError("CONFLICT", { message: `${email} is already on your team.` })
    }
    if (user?.member) {
      throw new ORPCError("CONFLICT", {
        message: `${email} already belongs to another MarshalDesk workspace. A person can be in one workspace at a time.`,
      })
    }
    const pending = await db.invitation.findFirst({
      where: { workspaceId: context.workspace.id, email, acceptedAt: null },
    })
    return issueInvite({
      workspace: context.workspace,
      inviter: context.member,
      email,
      role: input.role,
      existingId: pending?.id,
    })
  }),

  resendInvite: ownerOs.team.resendInvite.handler(async ({ context, input }) => {
    const inv = await db.invitation.findFirst({
      where: { id: input.id, workspaceId: context.workspace.id, acceptedAt: null },
    })
    if (!inv) throw new ORPCError("NOT_FOUND")
    return issueInvite({
      workspace: context.workspace,
      inviter: context.member,
      email: inv.email,
      role: inv.role,
      existingId: inv.id,
    })
  }),

  revokeInvite: ownerOs.team.revokeInvite.handler(async ({ context, input }) => {
    const updated = await db.invitation.updateMany({
      where: { id: input.id, workspaceId: context.workspace.id, acceptedAt: null },
      data: { revokedAt: new Date() },
    })
    if (!updated.count) throw new ORPCError("NOT_FOUND")
    return { ok: true as const }
  }),

  updateRole: ownerOs.team.updateRole.handler(async ({ context, input }) => {
    const target = await db.member.findFirst({
      where: { id: input.memberId, workspaceId: context.workspace.id },
    })
    if (!target) throw new ORPCError("NOT_FOUND")
    if (
      target.role === "owner" &&
      input.role !== "owner" &&
      (await ownerCount(context.workspace.id)) <= 1
    ) {
      throw new ORPCError("CONFLICT", { message: "A workspace needs at least one owner." })
    }
    await db.member.update({ where: { id: target.id }, data: { role: input.role } })
    return { ok: true as const }
  }),

  removeMember: ownerOs.team.removeMember.handler(async ({ context, input }) => {
    const target = await db.member.findFirst({
      where: { id: input.memberId, workspaceId: context.workspace.id },
    })
    if (!target) throw new ORPCError("NOT_FOUND")
    if (target.id === context.member.id) {
      throw new ORPCError("BAD_REQUEST", { message: "To leave the workspace yourself, use Leave." })
    }
    await db.member.delete({ where: { id: target.id } })
    // End their sessions, so they lose access right away.
    await db.session.deleteMany({ where: { userId: target.userId } })
    return { ok: true as const }
  }),

  leave: memberOs.team.leave.handler(async ({ context }) => {
    if (context.member.role === "owner" && (await ownerCount(context.workspace.id)) <= 1) {
      throw new ORPCError("CONFLICT", {
        message: "You are the only owner. Make someone else an owner before you leave.",
      })
    }
    await db.member.delete({ where: { id: context.member.id } })
    return { ok: true as const }
  }),
}

const INVITE_ERRORS: Record<string, string> = {
  INVITE_ACCEPTED: "This invitation has already been used.",
  INVITE_REVOKED: "This invitation was withdrawn. Ask for a new one.",
  INVITE_EXPIRED: "This invitation has expired. Ask for a new one.",
  INVITE_WRONG_EMAIL:
    "This invitation is for a different email address. Sign in with the invited address.",
  INVITE_UNVERIFIED: "Verify your email address first.",
  INVITE_OTHER_WORKSPACE:
    "You already belong to another MarshalDesk workspace. A person can be in one workspace at a time.",
}

const invitations = {
  preview: os.invitations.preview.handler(async ({ input }) => {
    const inv = await db.invitation.findUnique({
      where: { tokenHash: hashToken(input.token) },
      include: { workspace: { select: { name: true } }, invitedBy: { select: { name: true } } },
    })
    if (!inv) throw new ORPCError("NOT_FOUND", { message: "This invitation link is not valid." })
    return {
      workspaceName: inv.workspace.name,
      invitedByName: inv.invitedBy?.name ?? null,
      email: inv.email,
      role: inv.role,
      status: invitationStatus(inv),
    }
  }),

  mine: userOs.invitations.mine.handler(async ({ context }) => {
    if (!context.user.emailVerified) return []
    const rows = await db.invitation.findMany({
      where: {
        email: context.user.email.toLowerCase(),
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      include: { workspace: { select: { name: true } }, invitedBy: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    })
    return rows.map((r) => ({
      id: r.id,
      workspaceName: r.workspace.name,
      invitedByName: r.invitedBy?.name ?? null,
      role: r.role,
    }))
  }),

  accept: userOs.invitations.accept.handler(async ({ context, input }) => {
    const inv = input.token
      ? await db.invitation.findUnique({ where: { tokenHash: hashToken(input.token) } })
      : input.id
        ? await db.invitation.findUnique({ where: { id: input.id } })
        : null
    if (!inv) throw new ORPCError("NOT_FOUND", { message: "This invitation link is not valid." })
    try {
      const workspaceId = await acceptInvitation({ invitation: inv, user: context.user })
      await publish("workspace", workspaceId, { type: "workspace.updated" })
      return { workspaceId }
    } catch (err) {
      const message = INVITE_ERRORS[(err as Error).message]
      if (message) throw new ORPCError("CONFLICT", { message })
      throw err
    }
  }),
}

const workspace = {
  get: memberOs.workspace.get.handler(({ context }) => workspaceView(context.workspace.id)),

  create: userOs.workspace.create.handler(async ({ context, input }) => {
    const existing = await db.member.findUnique({ where: { userId: context.user.id } })
    if (existing) return workspaceView(existing.workspaceId)
    const ws = await db.workspace.create({
      data: {
        name: input.name,
        members: {
          create: {
            userId: context.user.id,
            role: "owner",
            name: context.user.name || context.user.email,
          },
        },
      },
    })
    return workspaceView(ws.id)
  }),

  // Autosave target. Partial updates; the dashboard debounces.
  update: memberOs.workspace.update.handler(async ({ context, input }) => {
    const data = { ...input }
    if (data.allowedDomains) data.allowedDomains = [...new Set(data.allowedDomains)]
    await db.workspace.update({ where: { id: context.workspace.id }, data })
    await publish("workspace", context.workspace.id, { type: "workspace.updated" })
    return workspaceView(context.workspace.id)
  }),

  avatarUploadUrl: memberOs.workspace.avatarUploadUrl.handler(async ({ context, input }) => {
    if (input.size > AVATAR_MAX_BYTES)
      throw new ORPCError("BAD_REQUEST", { message: "Images must be 2 MB or smaller." })
    const ext = input.contentType.split("/")[1]!.replace("jpeg", "jpg")
    const key = `workspaces/${context.workspace.id}/agent/${randomUUID()}.${ext}`
    const signed = await presignPut({
      bucket: BUCKETS.avatars,
      key,
      contentType: input.contentType,
    })
    return { url: signed.url, key, headers: signed.headers }
  }),

  // A presigned PUT cannot enforce size, so HEAD-check the object after upload.
  avatarConfirm: memberOs.workspace.avatarConfirm.handler(async ({ context, input }) => {
    if (!input.key.startsWith(`workspaces/${context.workspace.id}/agent/`))
      throw new ORPCError("FORBIDDEN")
    const head = await headObject(BUCKETS.avatars, input.key)
    if (!head) throw new ORPCError("BAD_REQUEST", { message: "Upload not found." })
    const typeOk = (AVATAR_CONTENT_TYPES as readonly string[]).includes(head.contentType)
    if (head.size > AVATAR_MAX_BYTES || !typeOk) {
      await deleteObject(BUCKETS.avatars, input.key).catch(() => {})
      throw new ORPCError("BAD_REQUEST", {
        message: "Use a PNG, JPEG, WebP or GIF of 2 MB or less.",
      })
    }
    const previous = context.workspace.agentAvatarKey
    await db.workspace.update({
      where: { id: context.workspace.id },
      data: { agentAvatarKey: input.key },
    })
    // A failed delete leaves an orphan. Acceptable in V1.
    if (previous && previous !== input.key)
      await deleteObject(BUCKETS.avatars, previous).catch(() => {})
    await publish("workspace", context.workspace.id, { type: "workspace.updated" })
    return workspaceView(context.workspace.id)
  }),

  dismissChecklist: memberOs.workspace.dismissChecklist.handler(async ({ context, input }) => {
    await db.workspace.update({
      where: { id: context.workspace.id },
      data: { checklistDismissedAt: input.dismissed ? new Date() : null },
    })
    return workspaceView(context.workspace.id)
  }),

  avatarRemove: memberOs.workspace.avatarRemove.handler(async ({ context }) => {
    const previous = context.workspace.agentAvatarKey
    await db.workspace.update({
      where: { id: context.workspace.id },
      data: { agentAvatarKey: null },
    })
    if (previous) await deleteObject(BUCKETS.avatars, previous).catch(() => {})
    await publish("workspace", context.workspace.id, { type: "workspace.updated" })
    return workspaceView(context.workspace.id)
  }),
}

const sources = {
  list: memberOs.sources.list.handler(async ({ context }) => {
    const rows = await db.source.findMany({
      where: { workspaceId: context.workspace.id },
      orderBy: { createdAt: "desc" },
    })
    return rows.map(toSource)
  }),

  // The browser uploads straight to storage. The file never passes through this server.
  uploadUrl: memberOs.sources.uploadUrl.handler(async ({ context, input }) => {
    const ext = input.filename.split(".").pop()?.toLowerCase() ?? ""
    const type = KNOWLEDGE_EXTENSIONS[ext]
    if (!type)
      throw new ORPCError("BAD_REQUEST", { message: "Upload a PDF, Markdown or TXT file." })
    if (input.size > KNOWLEDGE_MAX_BYTES)
      throw new ORPCError("BAD_REQUEST", { message: "Files must be 50 MB or smaller." })
    const id = randomUUID()
    const key = `workspaces/${context.workspace.id}/sources/${id}/${safeFilename(input.filename)}`
    const contentType =
      type === "pdf" ? "application/pdf" : type === "markdown" ? "text/markdown" : "text/plain"
    const source = await db.source.create({
      data: {
        id,
        workspaceId: context.workspace.id,
        title: input.filename.slice(0, 200),
        type,
        status: "uploaded",
        storageKey: key,
        sizeBytes: input.size,
      },
    })
    const signed = await presignPut({ bucket: BUCKETS.uploads, key, contentType, expiresIn: 600 })
    return { url: signed.url, key, headers: signed.headers, source: toSource(source) }
  }),

  createText: memberOs.sources.createText.handler(async ({ context, input }) => {
    const source = await db.source.create({
      data: {
        workspaceId: context.workspace.id,
        title: input.title,
        type: "raw",
        status: "uploaded",
        rawText: input.text,
        sizeBytes: Buffer.byteLength(input.text),
      },
    })
    after(() => callJobs("/ingest/text", { sourceId: source.id }))
    return toSource(source)
  }),

  retry: memberOs.sources.retry.handler(async ({ context, input }) => {
    const source = await db.source.findFirst({
      where: { id: input.id, workspaceId: context.workspace.id },
    })
    if (!source) throw new ORPCError("NOT_FOUND")
    after(() => callJobs("/ingest/source", { sourceId: source.id }))
    return toSource(source)
  }),

  delete: memberOs.sources.delete.handler(async ({ context, input }) => {
    const source = await db.source.findFirst({
      where: { id: input.id, workspaceId: context.workspace.id },
    })
    if (!source) throw new ORPCError("NOT_FOUND")
    await db.source.delete({ where: { id: source.id } })
    if (source.storageKey) await deleteObject(BUCKETS.uploads, source.storageKey).catch(() => {})
    const workspaceId = context.workspace.id
    after(() => callJobs("/suggested-questions", { workspaceId }))
    await publish("workspace", workspaceId, { type: "workspace.updated" })
    return { ok: true as const }
  }),

  chunks: memberOs.sources.chunks.handler(async ({ context, input }) => {
    const source = await db.source.findFirst({
      where: { id: input.id, workspaceId: context.workspace.id },
    })
    if (!source) throw new ORPCError("NOT_FOUND")
    if (source.readyRevision == null) return []
    return db.chunk.findMany({
      where: {
        sourceId: source.id,
        workspaceId: context.workspace.id,
        revision: source.readyRevision,
      },
      orderBy: { index: "asc" },
      select: { id: true, index: true, headingPath: true, content: true, tokens: true },
      take: 200,
    })
  }),
}

const lastMessageInclude = {
  visitor: true,
  messages: {
    orderBy: { createdAt: "desc" as const },
    take: 1,
    include: { member: { select: { name: true } } },
  },
}

const conversations = {
  list: memberOs.conversations.list.handler(async ({ context, input }) => {
    const rows = await db.conversation.findMany({
      where: {
        workspaceId: context.workspace.id,
        ...(input.state === "all"
          ? {}
          : input.state === "open"
            ? { state: { not: "closed" as const } }
            : { state: input.state }),
      },
      include: lastMessageInclude,
      orderBy: { lastMessageAt: "desc" },
      take: 200,
    })
    return rows.map((c) => toConversationSummary(c, context.workspace.agentName))
  }),

  get: memberOs.conversations.get.handler(async ({ context, input }) => {
    const c = await db.conversation.findFirst({
      where: { id: input.id, workspaceId: context.workspace.id },
      include: {
        visitor: true,
        messages: {
          orderBy: { createdAt: "asc" },
          include: { member: { select: { name: true } } },
        },
        agentTurns: { orderBy: { createdAt: "asc" } },
      },
    })
    if (!c) throw new ORPCError("NOT_FOUND")
    const summary = toConversationSummary(
      { ...c, messages: c.messages.slice(-1).reverse() },
      context.workspace.agentName,
    )
    return {
      ...summary,
      messages: c.messages.map((m) => toMessage(m, context.workspace.agentName)),
      agentTurns: c.agentTurns.map(toAgentTurn),
    }
  }),

  reply: memberOs.conversations.reply.handler(async ({ context, input }) => {
    try {
      const message = await memberReply({
        conversationId: input.id,
        workspaceId: context.workspace.id,
        memberId: context.member.id,
        body: input.body,
      })
      if (!message) throw new ORPCError("NOT_FOUND")
      return toMessage(message)
    } catch (err) {
      if ((err as Error).message === "CONVERSATION_CLOSED") {
        throw new ORPCError("CONFLICT", { message: "This conversation is closed." })
      }
      throw err
    }
  }),

  handBack: memberOs.conversations.handBack.handler(async ({ context, input }) => {
    const c = await handBack(input.id, context.workspace.id)
    if (!c) throw new ORPCError("NOT_FOUND")
    const full = await db.conversation.findUniqueOrThrow({
      where: { id: c.id },
      include: lastMessageInclude,
    })
    return toConversationSummary(full, context.workspace.agentName)
  }),

  close: memberOs.conversations.close.handler(async ({ context, input }) => {
    const c = await closeConversation(input.id, context.workspace.id)
    if (!c) throw new ORPCError("NOT_FOUND")
    const full = await db.conversation.findUniqueOrThrow({
      where: { id: c.id },
      include: lastMessageInclude,
    })
    return toConversationSummary(full, context.workspace.agentName)
  }),

  markRead: memberOs.conversations.markRead.handler(async ({ context, input }) => {
    const updated = await db.conversation.updateMany({
      where: { id: input.id, workspaceId: context.workspace.id, unreadCount: { gt: 0 } },
      data: { unreadCount: 0 },
    })
    if (updated.count)
      await emitConversation(await db.conversation.findUniqueOrThrow({ where: { id: input.id } }))
    return { ok: true as const }
  }),

  turn: memberOs.conversations.turn.handler(async ({ context, input }) => {
    const t = await db.agentTurn.findFirst({
      where: { id: input.id, workspaceId: context.workspace.id },
    })
    if (!t) throw new ORPCError("NOT_FOUND")
    return toAgentTurn(t)
  }),
}

const system = {
  status: memberOs.system.status.handler(() => systemStatus()),
}

const realtime = {
  ticket: memberOs.realtime.ticket.handler(async ({ context, input }) => {
    if (input.room === "workspace") {
      if (input.id !== context.workspace.id) throw new ORPCError("FORBIDDEN")
    } else {
      const c = await db.conversation.findFirst({
        where: { id: input.id, workspaceId: context.workspace.id },
        select: { id: true },
      })
      if (!c) throw new ORPCError("FORBIDDEN")
    }
    return ticket(roomName(input.room, input.id), "member", context.member.id, context.origin)
  }),
}

// ---------- Visitor procedures (the widget) ----------

const widget = {
  boot: os.widget.boot.handler(async ({ context, input }) => {
    const ws = await db.workspace.findUnique({ where: { id: input.workspaceId } })
    if (!ws) throw new ORPCError("NOT_FOUND")
    const host = hostOf(input.origin)
    // The dashboard's own "Test your agent" panel runs the real widget on the app's origin.
    const selfHost = hostOf(context.origin)
    const isSelf = host !== null && host === selfHost
    if (!isSelf && !isHostAllowed(host, ws.allowedDomains)) {
      throw new ORPCError("FORBIDDEN", {
        message: "This site is not an allowed domain for this widget.",
      })
    }
    // Development localhost never marks the snippet as installed.
    if (host && !isSelf && !isLocalHost(host) && !ws.snippetInstalledAt) {
      await db.workspace.update({ where: { id: ws.id }, data: { snippetInstalledAt: new Date() } })
      await publish("workspace", ws.id, { type: "workspace.updated" })
    }

    const meta = {
      ...deviceFromUserAgent(context.headers.get("user-agent")),
      ...geoFromHeaders(context.headers, input.timezone),
      timezone: input.timezone ?? null,
      language: primaryLanguage(input.language ?? context.headers.get("accept-language")),
      currentPage: input.page ?? null,
      lastSeenAt: new Date(),
    }

    const claims = input.visitorToken ? await verifyVisitorToken(input.visitorToken) : null
    let visitor =
      claims && claims.workspaceId === ws.id
        ? await db.visitor.findFirst({ where: { id: claims.visitorId, workspaceId: ws.id } })
        : null
    visitor = visitor
      ? await db.visitor.update({ where: { id: visitor.id }, data: meta })
      : await db.visitor.create({ data: { workspaceId: ws.id, ...meta } })

    const visitorToken =
      visitor.id === claims?.visitorId && input.visitorToken
        ? input.visitorToken
        : await signVisitorToken({ visitorId: visitor.id, workspaceId: ws.id })

    const open = await findOpenConversation(ws.id, visitor.id)
    const messages = open
      ? await db.message.findMany({
          where: { conversationId: open.id },
          orderBy: { createdAt: "asc" },
          include: { member: { select: { name: true } } },
          take: 200,
        })
      : []

    return {
      visitorToken,
      config: toWidgetConfig(ws, await readySourceCount(ws.id)),
      conversationId: open?.id ?? null,
      state: open?.state ?? null,
      messages: messages.map((m) => toMessage(m, ws.agentName)),
    }
  }),

  // Saves and returns. The agent runs after the response, kept alive with after().
  send: visitorOs.widget.send.handler(async ({ context, input }) => {
    const { conversation, message } = await addVisitorMessage({
      workspace: context.workspace,
      visitorId: context.visitor.id,
      body: input.body,
    })
    if (conversation.state === "ai") {
      after(() => runAgentTurn(conversation.id, message.id))
    }
    return {
      conversationId: conversation.id,
      state: conversation.state,
      message: toMessage(message),
    }
  }),

  requestHuman: visitorOs.widget.requestHuman.handler(async ({ context }) => {
    const open = await findOpenConversation(context.workspace.id, context.visitor.id)
    if (!open) {
      const c = await startWaitingConversation(context.workspace.id, context.visitor.id)
      return { conversationId: c.id, state: c.state }
    }
    const c = open.state === "ai" ? await handoff(open.id, "visitor_requested") : open
    return { conversationId: c.id, state: c.state }
  }),

  pageView: visitorOs.widget.pageView.handler(async ({ context, input }) => {
    await db.visitor.update({
      where: { id: context.visitor.id },
      data: { currentPage: input.page, lastSeenAt: new Date() },
    })
    return { ok: true as const }
  }),

  ticket: visitorOs.widget.ticket.handler(async ({ context, input }) => {
    const c = await db.conversation.findFirst({
      where: {
        id: input.conversationId,
        visitorId: context.visitor.id,
        workspaceId: context.workspace.id,
      },
      select: { id: true },
    })
    if (!c) throw new ORPCError("FORBIDDEN")
    return ticket(roomName("conversation", c.id), "visitor", context.visitor.id, context.origin)
  }),
}

export const router = os.router({
  me,
  team,
  invitations,
  workspace,
  sources,
  conversations,
  system,
  realtime,
  widget,
})
export type AppRouter = typeof router
