"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { authClient } from "@/lib/auth-client"
import { client } from "@/lib/orpc/client"

export function AcceptInvite({
  token,
  mode,
  signedInAs,
}: {
  token: string
  mode: "accept" | "wrong-account"
  signedInAs: string
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function accept() {
    setPending(true)
    setError(null)
    try {
      await client.invitations.accept({ token })
      router.replace("/dashboard")
      router.refresh()
    } catch (err) {
      setError((err as Error).message)
      setPending(false)
    }
  }

  async function switchAccount() {
    setPending(true)
    await authClient.signOut()
    router.refresh()
  }

  if (mode === "wrong-account") {
    return (
      <div className="space-y-3">
        <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
          You are signed in as <span className="text-foreground">{signedInAs}</span>. Sign out, then
          sign in or create an account with the invited address.
        </p>
        <Button
          variant="outline"
          className="h-10 w-full"
          onClick={switchAccount}
          disabled={pending}
        >
          Sign out and switch account
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <Button className="glow-primary h-10 w-full" onClick={accept} disabled={pending}>
        {pending ? "Joining…" : "Join the workspace"}
      </Button>
      <p className="text-center text-xs text-muted-foreground">Signed in as {signedInAs}</p>
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
