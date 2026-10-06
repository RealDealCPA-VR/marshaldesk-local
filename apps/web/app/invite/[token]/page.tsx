import { db } from "@marshaldesk/db"
import type { Metadata } from "next"
import Link from "next/link"
import { Logo } from "@/components/brand"
import { AcceptInvite } from "@/components/team/accept-invite"
import { buttonVariants } from "@/components/ui/button"
import { getMember, getSession } from "@/lib/session"
import { hashToken, invitationStatus } from "@/lib/team"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Join a workspace" }
export const dynamic = "force-dynamic"

const STATUS_TEXT = {
  accepted: "This invitation has already been used. If it was yours, sign in.",
  revoked: "This invitation was withdrawn. Ask the person who invited you for a new one.",
  expired: "This invitation has expired. Ask the person who invited you for a new one.",
}

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const inv = await db.invitation.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { workspace: { select: { name: true } }, invitedBy: { select: { name: true } } },
  })
  const session = await getSession()
  const member = session ? await getMember(session.user.id) : null
  const status = inv ? invitationStatus(inv) : null
  const next = `/invite/${token}`

  let content: React.ReactNode
  if (!inv) {
    content = (
      <Notice title="This link does not work">
        Check that you copied the whole link, or ask for a new invitation.
      </Notice>
    )
  } else if (status !== "pending") {
    content = <Notice title={`Invitation to ${inv.workspace.name}`}>{STATUS_TEXT[status!]}</Notice>
  } else {
    const intro = (
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Join {inv.workspace.name}</h1>
        <p className="text-sm text-muted-foreground">
          {inv.invitedBy?.name ?? "Someone"} invited{" "}
          <span className="text-foreground">{inv.email}</span> as{" "}
          {inv.role === "owner" ? "an owner" : "a team member"}. You will share the inbox, the
          knowledge base and the widget settings.
        </p>
      </div>
    )
    if (!session) {
      const email = encodeURIComponent(inv.email)
      content = (
        <div className="space-y-6">
          {intro}
          <div className="grid gap-2">
            <Link
              href={`/auth/sign-up?email=${email}&next=${encodeURIComponent(next)}`}
              className={cn(buttonVariants(), "glow-primary h-10")}
            >
              Create an account
            </Link>
            <Link
              href={`/auth/sign-in?email=${email}&next=${encodeURIComponent(next)}`}
              className={cn(buttonVariants({ variant: "outline" }), "h-10")}
            >
              I already have an account
            </Link>
          </div>
        </div>
      )
    } else if (session.user.email.toLowerCase() !== inv.email.toLowerCase()) {
      content = (
        <div className="space-y-6">
          {intro}
          <AcceptInvite token={token} mode="wrong-account" signedInAs={session.user.email} />
        </div>
      )
    } else if (member && member.workspaceId !== inv.workspaceId) {
      content = (
        <Notice title={`Invitation to ${inv.workspace.name}`}>
          You already belong to {member.workspace.name}. A person can be in one MarshalDesk
          workspace at a time. Leave it under Settings first, or ask to be invited with a different
          email.
        </Notice>
      )
    } else {
      content = (
        <div className="space-y-6">
          {intro}
          <AcceptInvite token={token} mode="accept" signedInAs={session.user.email} />
        </div>
      )
    }
  }

  return (
    <main className="surface-marketing relative isolate flex min-h-svh flex-col px-4 py-5 sm:px-8">
      <div aria-hidden className="backdrop-field absolute inset-0 -z-10 opacity-60" />
      <Link href="/" aria-label="MarshalDesk home" className="w-fit">
        <Logo />
      </Link>
      <div className="flex flex-1 items-center justify-center py-10">
        <div className="w-full max-w-sm">{content}</div>
      </div>
    </main>
  )
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="text-sm text-muted-foreground">{children}</p>
      <Link href="/" className="text-sm underline underline-offset-4">
        Go to MarshalDesk
      </Link>
    </div>
  )
}
