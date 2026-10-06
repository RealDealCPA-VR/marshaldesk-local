"use client"

import type { EmailNotifications } from "@marshaldesk/shared"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckIcon, Loader2Icon, MailIcon, TriangleAlertIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { client, orpc } from "@/lib/orpc/client"
import { cn } from "@/lib/utils"
import { PageHeader } from "../page-header"
import { TeamSection } from "./team-section"

const ALERTS: { value: EmailNotifications; title: string; body: string }[] = [
  {
    value: "all",
    title: "Everything",
    body: "New conversations, every handoff, and visitor replies in conversations your team is handling (at most one email per conversation every 10 minutes).",
  },
  {
    value: "handoffs",
    title: "Only when a visitor needs a person",
    body: "When the agent hands a conversation to your team, or a visitor asks for a person.",
  },
  {
    value: "off",
    title: "Off",
    body: "No emails. You still get sounds and browser notifications in the dashboard.",
  },
]

export function SettingsView() {
  const { data: me, isPending } = useQuery(orpc.me.get.queryOptions())
  return (
    <>
      <PageHeader title="Settings" />
      <div className="flex-1 space-y-10 p-4 sm:p-6">
        {isPending || !me ? (
          <Skeleton className="h-64 w-full max-w-3xl" />
        ) : (
          <div className="max-w-3xl space-y-12">
            <ProfileSection name={me.name} email={me.email} />
            <AlertsSection value={me.emailNotifications ?? "all"} email={me.email} />
            <TeamSection />
            <StatusSection />
          </div>
        )}
      </div>
    </>
  )
}

function SectionTitle({ title, body }: { title: string; body: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <p className="text-sm text-muted-foreground">{body}</p>
    </div>
  )
}

function ProfileSection({ name, email }: { name: string; email: string }) {
  const queryClient = useQueryClient()
  const [value, setValue] = useState(name)
  const save = useMutation({
    mutationFn: () => client.me.update({ name: value.trim() }),
    onSuccess: (next) => {
      queryClient.setQueryData(orpc.me.get.queryKey(), next)
      toast.success("Name saved. Visitors see it on your replies.")
    },
    onError: (err) => toast.error(err.message),
  })
  return (
    <section>
      <SectionTitle
        title="Your profile"
        body="Visitors see your name above the replies you send."
      />
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (value.trim() && value.trim() !== name) save.mutate()
        }}
      >
        <Field>
          <FieldLabel htmlFor="profile-name">Name</FieldLabel>
          <div className="flex gap-2">
            <Input
              id="profile-name"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              maxLength={80}
            />
            <Button
              type="submit"
              variant="outline"
              disabled={!value.trim() || value.trim() === name || save.isPending}
            >
              Save
            </Button>
          </div>
        </Field>
        <Field>
          <FieldLabel htmlFor="profile-email">Email</FieldLabel>
          <Input id="profile-email" value={email} readOnly disabled />
        </Field>
      </form>
    </section>
  )
}

function AlertsSection({ value, email }: { value: EmailNotifications; email: string }) {
  const queryClient = useQueryClient()
  const { data: status } = useQuery(orpc.system.status.queryOptions())
  const update = useMutation({
    mutationFn: (next: EmailNotifications) => client.me.update({ emailNotifications: next }),
    onSuccess: (next) => queryClient.setQueryData(orpc.me.get.queryKey(), next),
    onError: (err) => toast.error(err.message),
  })
  const test = useMutation({
    mutationFn: () => client.me.sendTestEmail(),
    onSuccess: (r) => toast.success(`Test email sent to ${r.to} through ${r.provider}.`),
    onError: (err) => toast.error(err.message),
  })
  return (
    <section>
      <SectionTitle
        title="Email alerts"
        body={`When visitors write in your widget, we email ${email} with the message and a link to the conversation.`}
      />
      <div role="radiogroup" aria-label="Email alerts" className="grid gap-2">
        {ALERTS.map((a) => (
          <button
            key={a.value}
            type="button"
            role="radio"
            aria-checked={value === a.value}
            onClick={() => update.mutate(a.value)}
            className={cn(
              "flex gap-3 rounded-xl border p-4 text-left transition-colors hover:bg-muted/40",
              value === a.value && "border-foreground/40 bg-muted/40",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border",
                value === a.value && "border-foreground",
              )}
            >
              {value === a.value && <span className="size-2 rounded-full bg-foreground" />}
            </span>
            <span>
              <span className="block text-sm font-medium">{a.title}</span>
              <span className="mt-0.5 block text-sm text-muted-foreground">{a.body}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="outline" onClick={() => test.mutate()} disabled={test.isPending}>
          {test.isPending ? <Loader2Icon className="animate-spin" /> : <MailIcon />}
          Send me a test email
        </Button>
        {status && <p className="text-sm text-muted-foreground">{status.email.detail}</p>}
      </div>
    </section>
  )
}

function StatusSection() {
  const { data, isPending } = useQuery({
    ...orpc.system.status.queryOptions(),
    refetchInterval: 60_000,
  })
  const rows = data
    ? [
        { label: "AI models", ...data.ai },
        { label: "Search (embeddings)", ...data.embeddings },
        { label: "Email", ...data.email },
      ]
    : []
  return (
    <section>
      <SectionTitle
        title="Connections"
        body="Which AI providers and email service this installation uses. They are set in .env by whoever runs MarshalDesk."
      />
      {isPending ? (
        <Skeleton className="h-28 w-full" />
      ) : (
        <ul className="divide-y rounded-xl border">
          {rows.map((r) => (
            <li key={r.label} className="flex gap-3 p-4 text-sm">
              {r.ok ? (
                <CheckIcon className="mt-0.5 size-4 shrink-0 text-success" aria-label="Working" />
              ) : (
                <TriangleAlertIcon
                  className="mt-0.5 size-4 shrink-0 text-destructive"
                  aria-label="Problem"
                />
              )}
              <div>
                <p className="font-medium">{r.label}</p>
                <p className="mt-0.5 text-muted-foreground">{r.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
