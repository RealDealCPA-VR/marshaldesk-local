"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { client } from "@/lib/orpc/client"

export function OnboardingForm({ alternative = false }: { alternative?: boolean }) {
  const router = useRouter()
  const [name, setName] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setPending(true)
    setError(null)
    try {
      await client.workspace.create({ name: name.trim() })
      router.replace("/dashboard")
      router.refresh()
    } catch (err) {
      setError((err as Error).message)
      setPending(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">
          {alternative ? "Or start your own workspace" : "Name your business"}
        </h1>
        <p className="text-sm text-muted-foreground">
          Visitors see this name in the widget. You can change it later.
        </p>
      </div>
      <Field>
        <FieldLabel htmlFor="business">Business name</FieldLabel>
        <Input
          id="business"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Acme Inc."
          className="h-10"
          autoFocus
          maxLength={80}
        />
        <FieldDescription>This creates your workspace.</FieldDescription>
      </Field>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="glow-primary h-10 w-full" disabled={pending || !name.trim()}>
        {pending ? "Creating workspace…" : "Continue"}
      </Button>
    </form>
  )
}
