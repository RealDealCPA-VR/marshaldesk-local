"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { client } from "@/lib/orpc/client"

type Pending = { id: string; workspaceName: string; invitedByName: string | null }

export function PendingInvitations({ invitations }: { invitations: Pending[] }) {
  const router = useRouter()
  const [joining, setJoining] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function join(id: string) {
    setJoining(id)
    setError(null)
    try {
      await client.invitations.accept({ id })
      router.replace("/dashboard")
      router.refresh()
    } catch (err) {
      setError((err as Error).message)
      setJoining(null)
    }
  }

  return (
    <section className="space-y-4">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">You have been invited</h1>
        <p className="text-sm text-muted-foreground">
          Join your team to share their inbox and knowledge base.
        </p>
      </div>
      <ul className="space-y-2">
        {invitations.map((inv) => (
          <li
            key={inv.id}
            className="flex items-center justify-between gap-3 rounded-lg border p-3"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{inv.workspaceName}</p>
              {inv.invitedByName && (
                <p className="text-xs text-muted-foreground">Invited by {inv.invitedByName}</p>
              )}
            </div>
            <Button size="sm" onClick={() => join(inv.id)} disabled={joining !== null}>
              {joining === inv.id ? "Joining…" : "Join"}
            </Button>
          </li>
        ))}
      </ul>
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
