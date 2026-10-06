import { db } from "@marshaldesk/db"
import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Logo } from "@/components/brand"
import { OnboardingForm } from "@/components/auth/onboarding-form"
import { PendingInvitations } from "@/components/team/pending-invitations"
import { getMember, getSession } from "@/lib/session"

export const metadata: Metadata = { title: "Name your business" }
export const dynamic = "force-dynamic"

export default async function OnboardingPage() {
  const session = await getSession()
  if (!session) redirect("/auth/sign-in")
  if (await getMember(session.user.id)) redirect("/dashboard")
  // Invited by a teammate? Offer to join their workspace before creating a new one.
  const invites = session.user.emailVerified
    ? await db.invitation.findMany({
        where: {
          email: session.user.email.toLowerCase(),
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        include: { workspace: { select: { name: true } }, invitedBy: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
      })
    : []
  return (
    <main className="surface-marketing relative isolate flex min-h-svh flex-col px-4 py-5 sm:px-8">
      <div aria-hidden className="backdrop-field absolute inset-0 -z-10 opacity-60" />
      <Logo />
      <div className="flex flex-1 items-center justify-center">
        <div className="w-full max-w-sm space-y-10">
          {invites.length > 0 && (
            <PendingInvitations
              invitations={invites.map((i) => ({
                id: i.id,
                workspaceName: i.workspace.name,
                invitedByName: i.invitedBy?.name ?? null,
              }))}
            />
          )}
          <OnboardingForm alternative={invites.length > 0} />
        </div>
      </div>
    </main>
  )
}
