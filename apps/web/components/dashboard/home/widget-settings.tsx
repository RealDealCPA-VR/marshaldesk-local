"use client"

import {
  AVATAR_CONTENT_TYPES,
  AVATAR_MAX_BYTES,
  domainSchema,
  updateWorkspaceSchema,
  type Workspace,
} from "@marshaldesk/shared"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import {
  CheckIcon,
  ImageUpIcon,
  Loader2Icon,
  TrashIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { WidgetView } from "@/components/widget/widget-view"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { client, orpc } from "@/lib/orpc/client"
import { cn } from "@/lib/utils"

type Draft = Pick<
  Workspace,
  "name" | "agentName" | "greeting" | "color" | "position" | "agentEnabled" | "allowedDomains"
>
type SaveState = "idle" | "saving" | "saved" | "failed"

const SWATCHES = ["#18181b", "#2563eb", "#16a34a", "#9333ea", "#e11d48", "#ea580c", "#0891b2"]

function pick(w: Workspace): Draft {
  return {
    name: w.name,
    agentName: w.agentName,
    greeting: w.greeting,
    color: w.color,
    position: w.position,
    agentEnabled: w.agentEnabled,
    allowedDomains: w.allowedDomains,
  }
}

function SaveIndicator({ state }: { state: SaveState }) {
  if (state === "idle") return null
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-xs",
        state === "failed" ? "text-destructive" : "text-muted-foreground",
      )}
      role="status"
    >
      {state === "saving" && <Loader2Icon className="size-3.5 animate-spin" />}
      {state === "saved" && <CheckIcon className="size-3.5" />}
      {state === "failed" && <TriangleAlertIcon className="size-3.5" />}
      {state === "saving" ? "Saving" : state === "saved" ? "Saved" : "Not saved"}
    </span>
  )
}

export function WidgetSettings({ workspace }: { workspace: Workspace }) {
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<Draft>(() => pick(workspace))
  const [saveState, setSaveState] = useState<SaveState>("idle")
  const [errors, setErrors] = useState<Partial<Record<keyof Draft, string>>>({})
  const [previewOpen, setPreviewOpen] = useState(true)
  const dirty = useRef<Partial<Draft>>({})
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const save = useMutation({
    mutationFn: (patch: Partial<Draft>) => client.workspace.update(patch),
    onMutate: () => setSaveState("saving"),
    onSuccess: (next) => {
      queryClient.setQueryData(orpc.workspace.get.queryKey(), next)
      setSaveState("saved")
    },
    onError: () => setSaveState("failed"),
  })

  // Autosave: no Save button. Debounce, validate, then send only what changed.
  function update<K extends keyof Draft>(key: K, value: Draft[K], delay = 600) {
    setDraft((d) => ({ ...d, [key]: value }))
    const parsed = updateWorkspaceSchema.shape[key].safeParse(value)
    if (!parsed.success) {
      setErrors((e) => ({ ...e, [key]: parsed.error.issues[0]?.message ?? "Invalid value" }))
      return
    }
    setErrors((e) => ({ ...e, [key]: undefined }))
    dirty.current = { ...dirty.current, [key]: parsed.data }
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      const patch = dirty.current
      dirty.current = {}
      save.mutate(patch)
    }, delay)
  }

  useEffect(() => () => clearTimeout(timer.current), [])

  const preview = {
    ...draft,
    agentAvatarUrl: workspace.agentAvatarUrl,
    agentActive: draft.agentEnabled && workspace.readySourceCount > 0,
    suggestedQuestions: workspace.suggestedQuestions,
  }

  return (
    <div className="flex flex-col gap-8 xl:flex-row">
      <div className="min-w-0 flex-1 space-y-8">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Widget</h2>
            <p className="text-sm text-muted-foreground">
              Changes save automatically and show in the preview right away.
            </p>
          </div>
          <SaveIndicator state={saveState} />
        </div>

        <AgentToggle
          workspace={workspace}
          enabled={draft.agentEnabled}
          onChange={(v) => update("agentEnabled", v, 0)}
        />

        <section className="grid gap-5 sm:grid-cols-2">
          <Field data-invalid={Boolean(errors.name)}>
            <FieldLabel htmlFor="ws-name">Business name</FieldLabel>
            <Input
              id="ws-name"
              value={draft.name}
              onChange={(e) => update("name", e.target.value)}
              maxLength={80}
            />
            <FieldError>{errors.name}</FieldError>
          </Field>
          <Field data-invalid={Boolean(errors.agentName)}>
            <FieldLabel htmlFor="ws-agent">Agent name</FieldLabel>
            <Input
              id="ws-agent"
              value={draft.agentName}
              onChange={(e) => update("agentName", e.target.value)}
              maxLength={40}
            />
            <FieldError>{errors.agentName}</FieldError>
          </Field>
          <Field data-invalid={Boolean(errors.greeting)} className="sm:col-span-2">
            <FieldLabel htmlFor="ws-greeting">Greeting</FieldLabel>
            <Textarea
              id="ws-greeting"
              value={draft.greeting}
              onChange={(e) => update("greeting", e.target.value)}
              maxLength={280}
              rows={2}
            />
            <FieldDescription>The first message a visitor sees.</FieldDescription>
            <FieldError>{errors.greeting}</FieldError>
          </Field>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-medium">Color</h3>
          <div className="flex flex-wrap items-center gap-2">
            {SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => update("color", c, 200)}
                className={cn(
                  "size-8 rounded-full border border-black/10 ring-offset-2 ring-offset-background transition-shadow",
                  draft.color.toLowerCase() === c && "ring-2 ring-ring",
                )}
                style={{ background: c }}
                aria-label={`Use ${c}`}
              />
            ))}
            <label className="ml-1 flex items-center gap-2 rounded-lg border px-2 py-1">
              <input
                type="color"
                value={draft.color}
                onChange={(e) => update("color", e.target.value, 400)}
                className="size-6 cursor-pointer rounded border-0 bg-transparent p-0"
                aria-label="Custom color"
              />
              <Input
                value={draft.color}
                onChange={(e) => update("color", e.target.value)}
                className="h-7 w-24 border-0 px-1 font-mono text-sm shadow-none focus-visible:ring-0"
                aria-label="Hex color"
              />
            </label>
          </div>
          {errors.color && <p className="text-sm text-destructive">{errors.color}</p>}
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-medium">Position</h3>
          <div className="grid max-w-md grid-cols-2 gap-3">
            {(["left", "right"] as const).map((pos) => (
              <button
                key={pos}
                type="button"
                onClick={() => update("position", pos, 0)}
                className={cn(
                  "rounded-xl border p-2 text-left transition-colors hover:bg-muted/50",
                  draft.position === pos && "border-foreground/40 bg-muted/40",
                )}
                aria-pressed={draft.position === pos}
              >
                <div className="relative h-20 overflow-hidden rounded-lg border bg-background">
                  <div
                    className={cn(
                      "absolute bottom-2 flex flex-col gap-1",
                      pos === "left" ? "left-2 items-start" : "right-2 items-end",
                    )}
                  >
                    <div className="h-9 w-[78%] min-w-16 rounded-md border bg-muted" />
                    <div className="size-4 rounded-full" style={{ background: draft.color }} />
                  </div>
                </div>
                <p className="mt-2 text-sm">{pos === "left" ? "Bottom left" : "Bottom right"}</p>
              </button>
            ))}
          </div>
        </section>

        <AvatarSection workspace={workspace} />
        <DomainsSection
          domains={draft.allowedDomains}
          onChange={(v) => update("allowedDomains", v, 0)}
        />
      </div>

      <aside className="w-full shrink-0 xl:sticky xl:top-20 xl:w-[400px] xl:self-start">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-medium">Preview</h3>
          <Button variant="ghost" size="sm" onClick={() => setPreviewOpen((o) => !o)}>
            {previewOpen ? "Show launcher only" : "Open widget"}
          </Button>
        </div>
        <div className="relative h-[620px] overflow-hidden rounded-xl border bg-[repeating-linear-gradient(45deg,var(--muted),var(--muted)_10px,transparent_10px,transparent_20px)]">
          <WidgetView
            variant="preview"
            config={preview}
            open={previewOpen}
            onOpenChange={setPreviewOpen}
            state="ai"
            messages={[
              {
                id: "p1",
                role: "visitor",
                kind: "text",
                body: "How do I reset my password?",
                authorName: null,
              },
              {
                id: "p2",
                role: "agent",
                kind: "text",
                body: "Open **Settings**, choose *Security*, then select **Reset password**. You will get an email with a link.",
                authorName: draft.agentName,
              },
            ]}
          />
        </div>
      </aside>
    </div>
  )
}

function AgentToggle({
  workspace,
  enabled,
  onChange,
}: {
  workspace: Workspace
  enabled: boolean
  onChange: (v: boolean) => void
}) {
  const ready = workspace.readySourceCount
  const status = !enabled
    ? "Off. New conversations wait for you."
    : ready === 0
      ? "On, but the knowledge base has no ready sources, so the widget is live chat for now."
      : `Answering from ${ready} ready source${ready === 1 ? "" : "s"}. Anything they do not cover is handed to you.`
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border p-4">
      <div>
        <p className="text-sm font-medium">Agent</p>
        <p className="mt-0.5 text-sm text-muted-foreground">{status}</p>
      </div>
      <Switch checked={enabled} onCheckedChange={onChange} aria-label="Agent on or off" />
    </div>
  )
}

function AvatarSection({ workspace }: { workspace: Workspace }) {
  const queryClient = useQueryClient()
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  async function upload(file: File) {
    if (!(AVATAR_CONTENT_TYPES as readonly string[]).includes(file.type)) {
      toast.error("Use a PNG, JPEG, WebP or GIF image.")
      return
    }
    if (file.size > AVATAR_MAX_BYTES) {
      toast.error("Images must be 2 MB or smaller.")
      return
    }
    setBusy(true)
    try {
      const signed = await client.workspace.avatarUploadUrl({
        contentType: file.type as (typeof AVATAR_CONTENT_TYPES)[number],
        size: file.size,
      })
      const res = await fetch(signed.url, { method: "PUT", body: file, headers: signed.headers })
      if (!res.ok) throw new Error(`Upload failed (${res.status})`)
      const next = await client.workspace.avatarConfirm({ key: signed.key })
      queryClient.setQueryData(orpc.workspace.get.queryKey(), next)
      toast.success("Avatar updated")
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ""
    }
  }

  async function remove() {
    setBusy(true)
    try {
      queryClient.setQueryData(orpc.workspace.get.queryKey(), await client.workspace.avatarRemove())
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-3">
      <h3 className="text-sm font-medium">Agent avatar</h3>
      <div className="flex items-center gap-3">
        {workspace.agentAvatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- served from the storage origin
          <img
            src={workspace.agentAvatarUrl}
            alt=""
            className="size-12 rounded-full border object-cover"
          />
        ) : (
          <span className="grid size-12 place-items-center rounded-full border text-sm text-muted-foreground">
            {workspace.agentName.slice(0, 1)}
          </span>
        )}
        <input
          ref={inputRef}
          type="file"
          accept={AVATAR_CONTENT_TYPES.join(",")}
          className="hidden"
          onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
        />
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          {busy ? <Loader2Icon className="animate-spin" /> : <ImageUpIcon />}
          Upload image
        </Button>
        {workspace.agentAvatarUrl && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={remove}
                  disabled={busy}
                  aria-label="Remove avatar"
                />
              }
            >
              <TrashIcon />
            </TooltipTrigger>
            <TooltipContent>Remove avatar</TooltipContent>
          </Tooltip>
        )}
      </div>
      <p className="text-xs text-muted-foreground">PNG, JPEG, WebP or GIF, up to 2 MB.</p>
    </section>
  )
}

function DomainsSection({
  domains,
  onChange,
}: {
  domains: string[]
  onChange: (v: string[]) => void
}) {
  const [value, setValue] = useState("")
  const [error, setError] = useState<string | null>(null)

  function add() {
    const parsed = domainSchema.safeParse(value)
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a domain")
      return
    }
    setError(null)
    setValue("")
    if (!domains.includes(parsed.data)) onChange([...domains, parsed.data])
  }

  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-sm font-medium">Allowed domains</h3>
        <p className="text-sm text-muted-foreground">
          The widget only loads on these sites. Use{" "}
          <code className="font-mono text-xs">*.example.com</code> for subdomains. Localhost is
          allowed automatically in development and is never stored.
        </p>
      </div>
      <form
        className="flex max-w-md gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          add()
        }}
      >
        <Input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="shop.example.com"
          aria-label="Domain"
        />
        <Button type="submit" variant="outline">
          Add
        </Button>
      </form>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {domains.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No domains yet. The widget will not load on any public site.
        </p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {domains.map((d) => (
            <li
              key={d}
              className="inline-flex items-center gap-1 rounded-md border bg-muted/40 py-0.5 pr-1 pl-2 font-mono text-xs"
            >
              {d}
              <button
                type="button"
                onClick={() => onChange(domains.filter((x) => x !== d))}
                className="grid size-5 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label={`Remove ${d}`}
              >
                <XIcon className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
