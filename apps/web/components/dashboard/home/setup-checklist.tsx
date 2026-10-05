"use client"

import type { Workspace } from "@marshaldesk/shared"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckIcon, ChevronRightIcon, TriangleAlertIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { client, orpc } from "@/lib/orpc/client"
import { cn } from "@/lib/utils"
import { useTestAgent } from "../test-agent"

type Step = {
  key: keyof Workspace["setup"]
  title: string
  body: string
  action: string
  run: () => void
}

/** Problems the owner must know about: the agent cannot reach its models. */
export function SystemAlerts() {
  const { data } = useQuery({ ...orpc.system.status.queryOptions(), refetchInterval: 60_000 })
  if (!data) return null
  const problems = [
    !data.ai.ok && { title: "The agent cannot reach its AI models", detail: data.ai.detail },
    !data.embeddings.ok && { title: "Search is not available", detail: data.embeddings.detail },
  ].filter(Boolean) as { title: string; detail: string }[]
  if (problems.length === 0) return null
  return (
    <div className="space-y-2">
      {problems.map((p) => (
        <div
          key={p.title}
          role="alert"
          className="flex gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm"
        >
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-destructive" />
          <div>
            <p className="font-medium">{p.title}</p>
            <p className="mt-0.5 text-muted-foreground">{p.detail}</p>
          </div>
        </div>
      ))}
    </div>
  )
}

/** Getting started: four steps, ticked off from real data, not from clicks. */
export function SetupChecklist({
  workspace,
  goToTab,
}: {
  workspace: Workspace
  goToTab: (tab: "widget" | "knowledge" | "install") => void
}) {
  const queryClient = useQueryClient()
  const { openTestAgent } = useTestAgent()
  const dismiss = useMutation({
    mutationFn: (dismissed: boolean) => client.workspace.dismissChecklist({ dismissed }),
    onSuccess: (next) => queryClient.setQueryData(orpc.workspace.get.queryKey(), next),
  })

  if (workspace.setup.dismissed) return null

  const steps: Step[] = [
    {
      key: "hasReadySource",
      title: "Teach the agent",
      body: "Upload a PDF, Markdown or text file, or paste text. The agent answers only from these.",
      action: "Add a source",
      run: () => goToTab("knowledge"),
    },
    {
      key: "customized",
      title: "Make the widget yours",
      body: "Set the agent's name, your greeting and your brand color.",
      action: "Style the widget",
      run: () => goToTab("widget"),
    },
    {
      key: "testedAgent",
      title: "Ask your agent a question",
      body: "Chat with the real widget right here and see how it answers.",
      action: "Test your agent",
      run: openTestAgent,
    },
    {
      key: "installed",
      title: "Put it on your website",
      body: "Paste one line on your site and add its domain to the allowed list.",
      action: "Install",
      run: () => goToTab("install"),
    },
  ]
  const done = steps.filter((s) => workspace.setup[s.key]).length
  const next = steps.find((s) => !workspace.setup[s.key])

  return (
    <section className="rounded-xl border bg-card p-4 sm:p-5" aria-labelledby="setup-title">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="setup-title" className="font-semibold tracking-tight">
            {next ? "Get set up" : "You're all set"}
          </h2>
          <p className="text-sm text-muted-foreground">
            {next
              ? `${done} of ${steps.length} done. Next: ${next.title.toLowerCase()}.`
              : "Your agent is answering on your website. New conversations land in your inbox."}
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => dismiss.mutate(true)}
          aria-label="Hide getting started"
          title="Hide getting started"
        >
          <XIcon />
        </Button>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className="h-full rounded-full bg-success transition-[width] duration-500"
          style={{ width: `${(done / steps.length) * 100}%` }}
        />
      </div>
      <ol className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((s, i) => {
          const complete = workspace.setup[s.key]
          const isNext = s === next
          return (
            <li
              key={s.key}
              className={cn(
                "flex flex-col rounded-lg border p-3",
                isNext && "border-foreground/30 bg-muted/40",
              )}
            >
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "grid size-5 shrink-0 place-items-center rounded-full border text-[11px]",
                    complete ? "border-success bg-success text-white" : "text-muted-foreground",
                  )}
                  aria-hidden
                >
                  {complete ? <CheckIcon className="size-3" /> : i + 1}
                </span>
                <p
                  className={cn(
                    "text-sm font-medium",
                    complete && "text-muted-foreground line-through",
                  )}
                >
                  {s.title}
                </p>
                <span className="sr-only">{complete ? "(done)" : "(to do)"}</span>
              </div>
              <p className="mt-1.5 flex-1 text-sm text-muted-foreground">{s.body}</p>
              {!complete && (
                <Button
                  variant={isNext ? "default" : "outline"}
                  size="sm"
                  className="mt-3 w-fit"
                  onClick={s.run}
                >
                  {s.action} <ChevronRightIcon />
                </Button>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
