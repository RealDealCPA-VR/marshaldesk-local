import { oc } from "@orpc/contract"
import { z } from "zod"
import {
  AVATAR_CONTENT_TYPES,
  agentTurnSchema,
  conversationDetailSchema,
  conversationStateSchema,
  conversationSummarySchema,
  memberSchema,
  messageSchema,
  realtimeTicketSchema,
  emailNotificationsSchema,
  invitationPreviewSchema,
  invitationSchema,
  memberRoleSchema,
  teamMemberSchema,
  systemStatusSchema,
  sourceSchema,
  updateWorkspaceSchema,
  widgetConfigSchema,
  workspaceSchema,
} from "./schemas"

// One contract, two doors: the RPC handler (/rpc) and the OpenAPI handler (/api/v1).
// workspaceId never comes from an input body. It comes from the session or the visitor token.

const presignedUploadSchema = z.object({
  url: z.string(),
  key: z.string(),
  headers: z.record(z.string(), z.string()),
})

const inviteResultSchema = z.object({
  invitation: invitationSchema,
  /** The link to share by hand if email is not set up. */
  inviteUrl: z.string(),
  emailed: z.boolean(),
  emailError: z.string().nullable(),
})

export const contract = {
  me: {
    get: oc.route({ method: "GET", path: "/me" }).output(memberSchema),
    update: oc
      .route({ method: "PATCH", path: "/me" })
      .input(
        z.object({
          name: z.string().trim().min(1).max(80).optional(),
          emailNotifications: emailNotificationsSchema.optional(),
        }),
      )
      .output(memberSchema),
    // Sends a sample visitor alert to your own address, so you can see where email lands.
    sendTestEmail: oc
      .route({ method: "POST", path: "/me/test-email" })
      .output(z.object({ to: z.string(), provider: z.string() })),
  },
  team: {
    list: oc.route({ method: "GET", path: "/team" }).output(
      z.object({
        members: z.array(teamMemberSchema),
        invitations: z.array(invitationSchema),
        canManage: z.boolean(),
      }),
    ),
    invite: oc
      .route({ method: "POST", path: "/team/invitations" })
      .input(
        z.object({
          email: z.email().trim().toLowerCase(),
          role: memberRoleSchema.default("member"),
        }),
      )
      .output(inviteResultSchema),
    resendInvite: oc
      .route({ method: "POST", path: "/team/invitations/{id}/resend" })
      .input(z.object({ id: z.string() }))
      .output(inviteResultSchema),
    revokeInvite: oc
      .route({ method: "DELETE", path: "/team/invitations/{id}" })
      .input(z.object({ id: z.string() }))
      .output(z.object({ ok: z.literal(true) })),
    updateRole: oc
      .route({ method: "PATCH", path: "/team/members/{memberId}" })
      .input(z.object({ memberId: z.string(), role: memberRoleSchema }))
      .output(z.object({ ok: z.literal(true) })),
    removeMember: oc
      .route({ method: "DELETE", path: "/team/members/{memberId}" })
      .input(z.object({ memberId: z.string() }))
      .output(z.object({ ok: z.literal(true) })),
    leave: oc
      .route({ method: "POST", path: "/team/leave" })
      .output(z.object({ ok: z.literal(true) })),
  },
  invitations: {
    // Public: what the invite link is for, before signing in.
    preview: oc
      .route({ method: "GET", path: "/invitations/preview" })
      .input(z.object({ token: z.string().min(10).max(200) }))
      .output(invitationPreviewSchema),
    // Pending invitations for your verified email (shown on onboarding).
    mine: oc.route({ method: "GET", path: "/invitations/mine" }).output(
      z.array(
        z.object({
          id: z.string(),
          workspaceName: z.string(),
          invitedByName: z.string().nullable(),
          role: memberRoleSchema,
        }),
      ),
    ),
    accept: oc
      .route({ method: "POST", path: "/invitations/accept" })
      .input(z.object({ token: z.string().optional(), id: z.string().optional() }))
      .output(z.object({ workspaceId: z.string() })),
  },
  workspace: {
    get: oc.route({ method: "GET", path: "/workspace" }).output(workspaceSchema),
    create: oc
      .route({ method: "POST", path: "/workspace" })
      .input(z.object({ name: z.string().trim().min(1).max(80) }))
      .output(workspaceSchema),
    update: oc
      .route({ method: "PATCH", path: "/workspace" })
      .input(updateWorkspaceSchema)
      .output(workspaceSchema),
    avatarUploadUrl: oc
      .route({ method: "POST", path: "/workspace/avatar/upload-url" })
      .input(
        z.object({ contentType: z.enum(AVATAR_CONTENT_TYPES), size: z.number().int().positive() }),
      )
      .output(presignedUploadSchema),
    avatarConfirm: oc
      .route({ method: "POST", path: "/workspace/avatar/confirm" })
      .input(z.object({ key: z.string() }))
      .output(workspaceSchema),
    avatarRemove: oc.route({ method: "DELETE", path: "/workspace/avatar" }).output(workspaceSchema),
    dismissChecklist: oc
      .route({ method: "POST", path: "/workspace/checklist/dismiss" })
      .input(z.object({ dismissed: z.boolean() }))
      .output(workspaceSchema),
  },
  sources: {
    list: oc.route({ method: "GET", path: "/sources" }).output(z.array(sourceSchema)),
    uploadUrl: oc
      .route({ method: "POST", path: "/sources/upload-url" })
      .input(
        z.object({
          filename: z.string().min(1).max(200),
          size: z.number().int().positive(),
        }),
      )
      .output(presignedUploadSchema.extend({ source: sourceSchema })),
    createText: oc
      .route({ method: "POST", path: "/sources/text" })
      .input(
        z.object({
          title: z.string().trim().min(1).max(120),
          text: z.string().trim().min(1).max(500_000),
        }),
      )
      .output(sourceSchema),
    retry: oc
      .route({ method: "POST", path: "/sources/{id}/retry" })
      .input(z.object({ id: z.string() }))
      .output(sourceSchema),
    delete: oc
      .route({ method: "DELETE", path: "/sources/{id}" })
      .input(z.object({ id: z.string() }))
      .output(z.object({ ok: z.literal(true) })),
    chunks: oc
      .route({ method: "GET", path: "/sources/{id}/chunks" })
      .input(z.object({ id: z.string() }))
      .output(
        z.array(
          z.object({
            id: z.string(),
            index: z.number(),
            headingPath: z.string(),
            content: z.string(),
            tokens: z.number(),
          }),
        ),
      ),
  },
  conversations: {
    list: oc
      .route({ method: "GET", path: "/conversations" })
      .input(
        z.object({
          state: z
            .union([conversationStateSchema, z.literal("open"), z.literal("all")])
            .default("open"),
        }),
      )
      .output(z.array(conversationSummarySchema)),
    get: oc
      .route({ method: "GET", path: "/conversations/{id}" })
      .input(z.object({ id: z.string() }))
      .output(conversationDetailSchema),
    reply: oc
      .route({ method: "POST", path: "/conversations/{id}/reply" })
      .input(z.object({ id: z.string(), body: z.string().trim().min(1).max(5000) }))
      .output(messageSchema),
    handBack: oc
      .route({ method: "POST", path: "/conversations/{id}/hand-back" })
      .input(z.object({ id: z.string() }))
      .output(conversationSummarySchema),
    close: oc
      .route({ method: "POST", path: "/conversations/{id}/close" })
      .input(z.object({ id: z.string() }))
      .output(conversationSummarySchema),
    markRead: oc
      .route({ method: "POST", path: "/conversations/{id}/read" })
      .input(z.object({ id: z.string() }))
      .output(z.object({ ok: z.literal(true) })),
    turn: oc
      .route({ method: "GET", path: "/agent-turns/{id}" })
      .input(z.object({ id: z.string() }))
      .output(agentTurnSchema),
  },
  system: {
    // Can the agent actually reach its models? Shown on Home so a broken gateway is never silent.
    status: oc.route({ method: "GET", path: "/system/status" }).output(systemStatusSchema),
  },
  realtime: {
    ticket: oc
      .route({ method: "POST", path: "/realtime/ticket" })
      .input(z.object({ room: z.enum(["workspace", "conversation"]), id: z.string() }))
      .output(realtimeTicketSchema),
  },
  // Visitor side. Authenticated with the visitor token, not a session.
  widget: {
    boot: oc
      .route({ method: "POST", path: "/widget/boot" })
      .input(
        z.object({
          workspaceId: z.string(),
          origin: z.string().max(300),
          page: z.string().max(2000).optional(),
          timezone: z.string().max(80).optional(),
          language: z.string().max(35).optional(),
          visitorToken: z.string().optional(),
        }),
      )
      .output(
        z.object({
          visitorToken: z.string(),
          config: widgetConfigSchema,
          conversationId: z.string().nullable(),
          state: conversationStateSchema.nullable(),
          messages: z.array(messageSchema),
        }),
      ),
    send: oc
      .route({ method: "POST", path: "/widget/messages" })
      .input(z.object({ body: z.string().trim().min(1).max(4000) }))
      .output(
        z.object({
          conversationId: z.string(),
          state: conversationStateSchema,
          message: messageSchema,
        }),
      ),
    requestHuman: oc.route({ method: "POST", path: "/widget/handoff" }).output(
      z.object({
        conversationId: z.string().nullable(),
        state: conversationStateSchema.nullable(),
      }),
    ),
    pageView: oc
      .route({ method: "POST", path: "/widget/page-view" })
      .input(z.object({ page: z.string().max(2000) }))
      .output(z.object({ ok: z.literal(true) })),
    ticket: oc
      .route({ method: "POST", path: "/widget/realtime-ticket" })
      .input(z.object({ conversationId: z.string() }))
      .output(realtimeTicketSchema),
  },
}

export type Contract = typeof contract
