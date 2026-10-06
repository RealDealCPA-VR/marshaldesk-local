import "server-only"
import { createHash, randomBytes } from "node:crypto"
import { db, type Invitation as DbInvitation } from "@marshaldesk/db"
import type { Invitation } from "@marshaldesk/shared"
import { publicUrl } from "./env"
import { escapeHtml, layout, sendMail } from "./mail"

// Team invitations: a 7-day link with a random token. Only its SHA-256 hash is stored,
// so a database leak does not leak usable links. The invitee must sign in with the
// invited email address (verified) to accept.

export const INVITE_TTL_MS = 7 * 24 * 3600_000

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex")
}

export function newToken() {
  const token = randomBytes(32).toString("base64url")
  return { token, tokenHash: hashToken(token) }
}

export function inviteUrl(token: string) {
  return `${publicUrl()}/invite/${token}`
}

export function invitationStatus(
  inv: Pick<DbInvitation, "acceptedAt" | "revokedAt" | "expiresAt">,
) {
  if (inv.acceptedAt) return "accepted" as const
  if (inv.revokedAt) return "revoked" as const
  if (inv.expiresAt.getTime() < Date.now()) return "expired" as const
  return "pending" as const
}

export function toInvitation(
  inv: DbInvitation & { invitedBy?: { name: string } | null },
): Invitation {
  return {
    id: inv.id,
    email: inv.email,
    role: inv.role,
    invitedByName: inv.invitedBy?.name ?? null,
    expiresAt: inv.expiresAt,
    expired: inv.expiresAt.getTime() < Date.now(),
    createdAt: inv.createdAt,
  }
}

/** Sends the invitation email. Returns an error message instead of throwing: the link still works. */
export async function sendInviteEmail(args: {
  to: string
  workspaceName: string
  inviterName: string
  role: "owner" | "member"
  url: string
}): Promise<string | null> {
  try {
    const subject = `${args.inviterName} invited you to ${args.workspaceName} on MarshalDesk`
    await sendMail({
      to: args.to,
      subject,
      text: `${args.inviterName} invited you to join ${args.workspaceName} on MarshalDesk as ${args.role === "owner" ? "an owner" : "a team member"}. You will share the inbox, the knowledge base and the widget settings.\n\nAccept the invitation: ${args.url}\n\nThe link works for 7 days. Sign in or create an account with ${args.to} to accept.`,
      html: layout({
        title: `Join ${args.workspaceName}`,
        body: `<p>${escapeHtml(args.inviterName)} invited you to join <strong>${escapeHtml(args.workspaceName)}</strong> on MarshalDesk as ${args.role === "owner" ? "an owner" : "a team member"}. You will share the inbox, the knowledge base and the widget settings.</p>
<p style="color:#52525b">Sign in or create an account with <strong>${escapeHtml(args.to)}</strong> to accept. The link works for 7 days.</p>`,
        action: { label: `Join ${args.workspaceName}`, url: args.url },
        footer: "If you did not expect this invitation, you can ignore this email.",
      }),
    })
    return null
  } catch (err) {
    console.warn("[team] invitation email failed:", (err as Error).message)
    return (err as Error).message
  }
}

/** Accepts an invitation for a signed-in, verified user. Throws with a message the UI can show. */
export async function acceptInvitation(args: {
  invitation: DbInvitation
  user: { id: string; email: string; name: string; emailVerified: boolean }
}) {
  const { invitation, user } = args
  const status = invitationStatus(invitation)
  if (status !== "pending") throw new Error(`INVITE_${status.toUpperCase()}`)
  if (user.email.toLowerCase() !== invitation.email.toLowerCase())
    throw new Error("INVITE_WRONG_EMAIL")
  if (!user.emailVerified) throw new Error("INVITE_UNVERIFIED")

  const existing = await db.member.findUnique({ where: { userId: user.id } })
  if (existing && existing.workspaceId !== invitation.workspaceId)
    throw new Error("INVITE_OTHER_WORKSPACE")

  await db.$transaction(async (tx) => {
    if (!existing) {
      await tx.member.create({
        data: {
          workspaceId: invitation.workspaceId,
          userId: user.id,
          role: invitation.role,
          name: user.name || user.email,
        },
      })
    }
    await tx.invitation.update({ where: { id: invitation.id }, data: { acceptedAt: new Date() } })
  })
  return invitation.workspaceId
}
