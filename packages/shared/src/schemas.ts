import { z } from "zod"

// Vocabulary lives in CONTEXT.md. Use those words: workspace, member, visitor,
// widget, conversation, agent, handoff, waiting, source, knowledge base.

export const conversationStateSchema = z.enum(["ai", "waiting", "human", "closed"])
export type ConversationState = z.infer<typeof conversationStateSchema>

export const messageRoleSchema = z.enum(["visitor", "agent", "member", "system"])
export const messageKindSchema = z.enum(["text", "handoff", "closed", "handed_back"])
export const sourceStatusSchema = z.enum(["uploaded", "processing", "ready", "failed"])
export const sourceTypeSchema = z.enum(["pdf", "markdown", "text", "raw"])
export const widgetPositionSchema = z.enum(["left", "right"])

export const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex color like #18181b")

/** A bare hostname, optionally with a leading "*." wildcard. No scheme, no path. */
export const domainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((v) =>
    v
      .replace(/^https?:\/\//, "")
      .replace(/\/.*$/, "")
      .replace(/:\d+$/, ""),
  )
  .pipe(
    z.string().regex(/^(\*\.)?([a-z0-9-]+\.)*[a-z0-9-]+$/, "Enter a domain like shop.example.com"),
  )

export const widgetSettingsSchema = z.object({
  name: z.string().trim().min(1).max(80),
  agentName: z.string().trim().min(1).max(40),
  greeting: z.string().trim().min(1).max(280),
  color: hexColorSchema,
  position: widgetPositionSchema,
  agentEnabled: z.boolean(),
  allowedDomains: z.array(domainSchema).max(20),
})
export type WidgetSettings = z.infer<typeof widgetSettingsSchema>

export const updateWorkspaceSchema = widgetSettingsSchema.partial()

export const workspaceSchema = widgetSettingsSchema.extend({
  id: z.string(),
  agentAvatarUrl: z.string().nullable(),
  suggestedQuestions: z.array(z.string()),
  snippetInstalledAt: z.date().nullable(),
  readySourceCount: z.number(),
  /** Agent answers only when it is switched on and at least one source is ready. */
  agentActive: z.boolean(),
  /** Progress through the getting-started checklist, computed from real data. */
  setup: z.object({
    hasReadySource: z.boolean(),
    customized: z.boolean(),
    testedAgent: z.boolean(),
    installed: z.boolean(),
    dismissed: z.boolean(),
  }),
})
export type Workspace = z.infer<typeof workspaceSchema>

const serviceStatusSchema = z.object({
  ok: z.boolean(),
  /** Plain-language explanation, including what to do when it is not ok. */
  detail: z.string(),
})
export const systemStatusSchema = z.object({
  ai: serviceStatusSchema,
  embeddings: serviceStatusSchema,
  email: serviceStatusSchema,
  checkedAt: z.date(),
})
export type SystemStatus = z.infer<typeof systemStatusSchema>

export const memberRoleSchema = z.enum(["owner", "member"])
export type MemberRole = z.infer<typeof memberRoleSchema>
export const emailNotificationsSchema = z.enum(["all", "handoffs", "off"])
export type EmailNotifications = z.infer<typeof emailNotificationsSchema>

export const memberSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  imageUrl: z.string().nullable(),
  workspaceId: z.string().nullable(),
  role: memberRoleSchema.nullable(),
  emailNotifications: emailNotificationsSchema.nullable(),
})
export type Member = z.infer<typeof memberSchema>

export const teamMemberSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: memberRoleSchema,
  imageUrl: z.string().nullable(),
  isYou: z.boolean(),
  createdAt: z.date(),
})
export type TeamMember = z.infer<typeof teamMemberSchema>

export const invitationSchema = z.object({
  id: z.string(),
  email: z.string(),
  role: memberRoleSchema,
  invitedByName: z.string().nullable(),
  expiresAt: z.date(),
  expired: z.boolean(),
  createdAt: z.date(),
})
export type Invitation = z.infer<typeof invitationSchema>

export const invitationPreviewSchema = z.object({
  workspaceName: z.string(),
  invitedByName: z.string().nullable(),
  email: z.string(),
  role: memberRoleSchema,
  status: z.enum(["pending", "accepted", "revoked", "expired"]),
})
export type InvitationPreview = z.infer<typeof invitationPreviewSchema>

export const messageSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  role: messageRoleSchema,
  kind: messageKindSchema,
  body: z.string(),
  authorName: z.string().nullable(),
  createdAt: z.date(),
})
export type Message = z.infer<typeof messageSchema>

export const visitorSchema = z.object({
  id: z.string(),
  country: z.string().nullable(),
  region: z.string().nullable(),
  city: z.string().nullable(),
  timezone: z.string().nullable(),
  language: z.string().nullable(),
  browser: z.string().nullable(),
  os: z.string().nullable(),
  device: z.string().nullable(),
  currentPage: z.string().nullable(),
  createdAt: z.date(),
  lastSeenAt: z.date(),
})
export type Visitor = z.infer<typeof visitorSchema>

export const conversationSummarySchema = z.object({
  id: z.string(),
  state: conversationStateSchema,
  handoffReason: z.string().nullable(),
  lastMessageAt: z.date(),
  unreadCount: z.number(),
  createdAt: z.date(),
  visitor: visitorSchema,
  lastMessage: messageSchema.nullable(),
})
export type ConversationSummary = z.infer<typeof conversationSummarySchema>

export const agentTurnSchema = z.object({
  id: z.string(),
  visitorMessageId: z.string(),
  agentMessageId: z.string().nullable(),
  classification: z.string(),
  language: z.string().nullable(),
  outcome: z.string(),
  handoffReason: z.string().nullable(),
  topSimilarity: z.number().nullable(),
  retrievalQuery: z.string().nullable(),
  sources: z.array(
    z.object({
      chunkId: z.string(),
      sourceTitle: z.string(),
      similarity: z.number(),
      used: z.boolean(),
    }),
  ),
  models: z.record(z.string(), z.string()),
  timings: z.record(z.string(), z.number()),
  error: z.string().nullable(),
  createdAt: z.date(),
})
export type AgentTurn = z.infer<typeof agentTurnSchema>

export const conversationDetailSchema = conversationSummarySchema.extend({
  messages: z.array(messageSchema),
  agentTurns: z.array(agentTurnSchema),
})
export type ConversationDetail = z.infer<typeof conversationDetailSchema>

export const sourceSchema = z.object({
  id: z.string(),
  title: z.string(),
  type: sourceTypeSchema,
  status: sourceStatusSchema,
  sizeBytes: z.number(),
  chunkCount: z.number(),
  error: z.string().nullable(),
  hasReadyVersion: z.boolean(),
  createdAt: z.date(),
  updatedAt: z.date(),
})
export type Source = z.infer<typeof sourceSchema>

export const KNOWLEDGE_MAX_BYTES = 50 * 1024 * 1024
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024
export const AVATAR_CONTENT_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const
export const KNOWLEDGE_EXTENSIONS: Record<string, "pdf" | "markdown" | "text"> = {
  pdf: "pdf",
  md: "markdown",
  markdown: "markdown",
  txt: "text",
}

/** Public widget settings, safe to show a visitor. */
export const widgetConfigSchema = z.object({
  workspaceId: z.string(),
  name: z.string(),
  agentName: z.string(),
  greeting: z.string(),
  color: z.string(),
  position: widgetPositionSchema,
  agentAvatarUrl: z.string().nullable(),
  agentActive: z.boolean(),
  suggestedQuestions: z.array(z.string()),
})
export type WidgetConfig = z.infer<typeof widgetConfigSchema>

export const realtimeTicketSchema = z.object({ url: z.string(), token: z.string() })
