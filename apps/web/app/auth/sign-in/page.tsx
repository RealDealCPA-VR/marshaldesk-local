import type { Metadata } from "next"
import { SignInForm } from "@/components/auth/sign-in-form"
import { googleAuthEnabled } from "@/lib/env"

export const metadata: Metadata = { title: "Sign in" }
export const dynamic = "force-dynamic"

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; email?: string }>
}) {
  const { next, email } = await searchParams
  const safeNext = next?.startsWith("/") && !next.startsWith("//") ? next : "/dashboard"
  return (
    <SignInForm googleEnabled={googleAuthEnabled()} next={safeNext} initialEmail={email ?? ""} />
  )
}
