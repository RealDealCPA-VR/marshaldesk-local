import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Logo } from "@/components/brand"
import { OnboardingForm } from "@/components/auth/onboarding-form"
import { getMember, getSession } from "@/lib/session"

export const metadata: Metadata = { title: "Name your business" }
export const dynamic = "force-dynamic"

export default async function OnboardingPage() {
  const session = await getSession()
  if (!session) redirect("/auth/sign-in")
  if (await getMember(session.user.id)) redirect("/dashboard")
  return (
    <main className="surface-marketing relative isolate flex min-h-svh flex-col px-4 py-5 sm:px-8">
      <div aria-hidden className="backdrop-field absolute inset-0 -z-10 opacity-60" />
      <Logo />
      <div className="flex flex-1 items-center justify-center">
        <div className="w-full max-w-sm">
          <OnboardingForm />
        </div>
      </div>
    </main>
  )
}
