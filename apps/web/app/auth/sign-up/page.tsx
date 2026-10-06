import type { Metadata } from "next"
import { SignUpForm } from "@/components/auth/sign-up-form"
import { googleAuthEnabled } from "@/lib/env"

export const metadata: Metadata = { title: "Create account" }
export const dynamic = "force-dynamic"

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; email?: string }>
}) {
  const { next, email } = await searchParams
  // An invitation link sends people back to /invite/... after they verify their email.
  const safeNext = next?.startsWith("/") && !next.startsWith("//") ? next : "/onboarding"
  return (
    <SignUpForm googleEnabled={googleAuthEnabled()} next={safeNext} initialEmail={email ?? ""} />
  )
}
