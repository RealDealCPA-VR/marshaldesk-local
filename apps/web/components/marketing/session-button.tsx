"use client"

import Link from "next/link"
import { buttonVariants } from "@/components/ui/button"
import { authClient } from "@/lib/auth-client"
import { cn } from "@/lib/utils"

// Read the session on the client so the marketing page stays static.
// This avoids the homepage -> sign-in -> dashboard double redirect when a session exists.
export function SessionButton({ className }: { className?: string }) {
  const { data, isPending } = authClient.useSession()
  if (isPending) {
    return (
      <span
        className={cn(
          buttonVariants({ variant: "ghost" }),
          "w-24 animate-pulse bg-muted/40",
          className,
        )}
      />
    )
  }
  return data ? (
    <Link href="/dashboard" className={cn(buttonVariants({ variant: "secondary" }), className)}>
      Dashboard
    </Link>
  ) : (
    <Link href="/auth/sign-in" className={cn(buttonVariants({ variant: "ghost" }), className)}>
      Sign in
    </Link>
  )
}
