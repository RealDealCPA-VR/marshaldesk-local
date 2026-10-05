"use client"

import {
  KNOWLEDGE_EXTENSIONS,
  KNOWLEDGE_MAX_BYTES,
  type Source,
  type Workspace,
} from "@marshaldesk/shared"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  FileTextIcon,
  Loader2Icon,
  MessageCircleQuestionIcon,
  PlusIcon,
  RotateCwIcon,
  ScanTextIcon,
  SparklesIcon,
  TrashIcon,
  UploadIcon,
} from "lucide-react"
import { useRef, useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { client, orpc } from "@/lib/orpc/client"
import { cn } from "@/lib/utils"
import { useTestAgent } from "../test-agent"

function formatBytes(n: number) {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

/** A check drawn once, when you watch a source become ready. No animated-icon library. */
function DrawnCheck() {
  return (
    <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden>
      <path
        d="M3 8.5l3 3 7-7"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="animate-draw-check"
      />
    </svg>
  )
}

function StatusBadge({ source, justReady }: { source: Source; justReady: boolean }) {
  if (source.status === "ready") {
    return (
      <Badge variant="outline" className="gap-1 border-success/40 text-success">
        {justReady ? (
          <DrawnCheck />
        ) : (
          <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden>
            <path
              d="M3 8.5l3 3 7-7"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
        Ready
      </Badge>
    )
  }
  if (source.status === "failed") return <Badge variant="destructive">Failed</Badge>
  return (
    <Badge variant="outline" className="gap-1 text-muted-foreground">
      <Loader2Icon className="size-3 animate-spin" />
      {source.status === "uploaded" ? "Uploaded" : "Processing"}
    </Badge>
  )
}

export function KnowledgePanel({ workspace }: { workspace: Workspace }) {
  const queryClient = useQueryClient()
  const { data: sources, isPending } = useQuery(orpc.sources.list.queryOptions())
  const { openTestAgent } = useTestAgent()
  const [uploading, setUploading] = useState<string[]>([])
  const [textOpen, setTextOpen] = useState(false)
  const [chunksFor, setChunksFor] = useState<Source | null>(null)
  const [dragging, setDragging] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const [justReady, setJustReady] = useState<Set<string>>(new Set())
  const [prevSources, setPrevSources] = useState(sources)
  // Adjust state when the list changes: remember which sources just turned ready, to draw the check once.
  if (sources !== prevSources) {
    const before = new Map(prevSources?.map((s) => [s.id, s.status]))
    const fresh = (sources ?? []).filter(
      (s) => before.has(s.id) && before.get(s.id) !== "ready" && s.status === "ready",
    )
    setPrevSources(sources)
    if (fresh.length) setJustReady((prev) => new Set([...prev, ...fresh.map((s) => s.id)]))
  }

  const refresh = () => queryClient.invalidateQueries({ queryKey: orpc.sources.list.queryKey() })

  async function uploadFiles(files: File[]) {
    for (const file of files) {
      const ext = file.name.split(".").pop()?.toLowerCase() ?? ""
      if (!KNOWLEDGE_EXTENSIONS[ext]) {
        toast.error(`${file.name}: upload a PDF, Markdown or TXT file.`)
        continue
      }
      if (file.size > KNOWLEDGE_MAX_BYTES) {
        toast.error(`${file.name}: files must be 50 MB or smaller.`)
        continue
      }
      setUploading((u) => [...u, file.name])
      try {
        // The browser uploads straight to storage with a short-lived presigned PUT.
        const signed = await client.sources.uploadUrl({ filename: file.name, size: file.size })
        await refresh()
        const res = await fetch(signed.url, { method: "PUT", body: file, headers: signed.headers })
        if (!res.ok) throw new Error(`Upload failed (${res.status})`)
      } catch (err) {
        toast.error(`${file.name}: ${(err as Error).message}`)
      } finally {
        setUploading((u) => u.filter((n) => n !== file.name))
        await refresh()
      }
    }
  }

  const remove = useMutation({
    mutationFn: (id: string) => client.sources.delete({ id }),
    onSuccess: () => {
      void refresh()
      void queryClient.invalidateQueries({ queryKey: orpc.workspace.get.queryKey() })
    },
    onError: (err) => toast.error(err.message),
  })

  // A one-click sample, so a new owner can watch the agent work before writing anything.
  const sample = useMutation({
    mutationFn: async () => {
      const res = await fetch("/samples/northwind-help.md")
      if (!res.ok) throw new Error("Could not load the sample")
      return client.sources.createText({
        title: "Sample: Northwind help center",
        text: await res.text(),
      })
    },
    onSuccess: () => {
      void refresh()
      toast.success("Sample added. It is ready to answer in a few seconds.")
    },
    onError: (err) => toast.error(err.message),
  })

  const retry = useMutation({
    mutationFn: (id: string) => client.sources.retry({ id }),
    onSuccess: () => void refresh(),
  })

  return (
    <div className="max-w-4xl space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Knowledge base</h2>
          <p className="text-sm text-muted-foreground">
            The agent answers only from these sources. PDF, Markdown and TXT, up to 50 MB each.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setTextOpen(true)}>
            <PlusIcon /> Add text
          </Button>
          <Button onClick={() => fileRef.current?.click()}>
            <UploadIcon /> Upload files
          </Button>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept=".pdf,.md,.markdown,.txt"
            className="hidden"
            onChange={(e) => {
              void uploadFiles(Array.from(e.target.files ?? []))
              e.target.value = ""
            }}
          />
        </div>
      </div>

      {workspace.readySourceCount > 0 && !workspace.setup.testedAgent && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-success/40 bg-success/5 p-4">
          <p className="text-sm">
            <span className="font-medium">Your agent can answer now.</span>{" "}
            <span className="text-muted-foreground">
              Ask it something your sources cover, and something they do not.
            </span>
          </p>
          <Button size="sm" onClick={openTestAgent}>
            <MessageCircleQuestionIcon /> Test your agent
          </Button>
        </div>
      )}

      <div
        role="button"
        tabIndex={0}
        aria-label="Choose files to upload, or drop them here"
        onClick={() => fileRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            fileRef.current?.click()
          }
        }}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          void uploadFiles(Array.from(e.dataTransfer.files))
        }}
        className={cn(
          "cursor-pointer rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground transition-colors hover:bg-muted/30 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
          dragging && "border-foreground/40 bg-muted/40",
        )}
      >
        Drop files here, or click to choose. PDF, Markdown or TXT.
        {uploading.length > 0 && (
          <p className="mt-2 inline-flex items-center gap-2 text-foreground">
            <Loader2Icon className="size-4 animate-spin" /> Uploading {uploading.join(", ")}
          </p>
        )}
      </div>

      <section>
        {isPending ? (
          <div className="space-y-2">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : !sources?.length ? (
          <div className="rounded-xl border p-8 text-center">
            <p className="text-sm font-medium">No sources yet</p>
            <p className="mx-auto mt-1 max-w-lg text-sm text-muted-foreground">
              Until a source is ready the agent stays quiet: the widget works as live chat and every
              conversation waits for you. Upload your FAQ, policies or product docs.
            </p>
            <Button
              variant="outline"
              size="sm"
              className="mt-4"
              onClick={() => sample.mutate()}
              disabled={sample.isPending}
            >
              {sample.isPending ? <Loader2Icon className="animate-spin" /> : <SparklesIcon />}
              Try it with a sample help center
            </Button>
          </div>
        ) : (
          <ul className="divide-y rounded-xl border">
            {sources.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <FileTextIcon className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{s.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {s.type === "raw" ? "Text" : s.type.toUpperCase()} · {formatBytes(s.sizeBytes)}
                    {s.status === "ready" || s.hasReadyVersion
                      ? ` · ${s.chunkCount} chunk${s.chunkCount === 1 ? "" : "s"}`
                      : ""}
                  </p>
                  {s.error && (
                    <p className="mt-1 text-xs text-destructive">
                      {s.error}
                      {s.hasReadyVersion && s.status === "ready"
                        ? " The previous version is still answering."
                        : ""}
                    </p>
                  )}
                </div>
                <StatusBadge source={s} justReady={justReady.has(s.id)} />
                <div className="flex items-center gap-1">
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => setChunksFor(s)}
                          disabled={!s.hasReadyVersion}
                          aria-label="Preview chunks"
                        />
                      }
                    >
                      <ScanTextIcon />
                    </TooltipTrigger>
                    <TooltipContent>Preview chunks</TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => retry.mutate(s.id)}
                          aria-label="Process again"
                        />
                      }
                    >
                      <RotateCwIcon />
                    </TooltipTrigger>
                    <TooltipContent>Process again</TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => {
                            if (confirm(`Delete "${s.title}"? The agent will stop using it.`))
                              remove.mutate(s.id)
                          }}
                          aria-label="Delete source"
                        />
                      }
                    >
                      <TrashIcon />
                    </TooltipTrigger>
                    <TooltipContent>Delete source</TooltipContent>
                  </Tooltip>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-medium">Suggested questions</h3>
          <p className="text-sm text-muted-foreground">
            Written from your sources, refreshed whenever they change. Visitors can tap them.
          </p>
        </div>
        {workspace.suggestedQuestions.length === 0 ? (
          <p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
            {workspace.readySourceCount > 0 ? (
              <>
                <Loader2Icon className="size-3.5 animate-spin" /> Writing them from your sources…
              </>
            ) : (
              "None yet. They appear once a source is ready."
            )}
          </p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {workspace.suggestedQuestions.map((q) => (
              <li
                key={q}
                className="flex min-h-12 items-center rounded-lg border px-3 py-2 text-sm"
              >
                {q}
              </li>
            ))}
          </ul>
        )}
      </section>

      <AddTextDialog open={textOpen} onOpenChange={setTextOpen} onCreated={refresh} />
      <ChunksDialog source={chunksFor} onClose={() => setChunksFor(null)} />
    </div>
  )
}

function AddTextDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  onCreated: () => void
}) {
  const [title, setTitle] = useState("")
  const [text, setText] = useState("")
  const create = useMutation({
    mutationFn: () => client.sources.createText({ title, text }),
    onSuccess: () => {
      onCreated()
      onOpenChange(false)
      setTitle("")
      setText("")
    },
    onError: (err) => toast.error(err.message),
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add text</DialogTitle>
          <DialogDescription>
            Paste anything the agent should know. Markdown headings help it find the right part.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Field>
            <FieldLabel htmlFor="src-title">Title</FieldLabel>
            <Input
              id="src-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Shipping policy"
              maxLength={120}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="src-text">Text</FieldLabel>
            <Textarea
              id="src-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={12}
              className="max-h-[50vh] font-mono text-sm"
            />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => create.mutate()}
            disabled={!title.trim() || !text.trim() || create.isPending}
          >
            {create.isPending ? "Adding…" : "Add source"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ChunksDialog({ source, onClose }: { source: Source | null; onClose: () => void }) {
  const { data, isPending } = useQuery({
    ...orpc.sources.chunks.queryOptions({ input: { id: source?.id ?? "" } }),
    enabled: Boolean(source),
  })
  return (
    <Dialog open={Boolean(source)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{source?.title}</DialogTitle>
          <DialogDescription>
            {data
              ? `${data.length} chunk${data.length === 1 ? "" : "s"}. Each starts with its heading path.`
              : "Loading chunks"}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
          {isPending ? (
            <Skeleton className="h-40 w-full" />
          ) : (
            data?.map((c) => (
              <article key={c.id} className="rounded-lg border p-3">
                <p className="mb-2 text-xs text-muted-foreground">
                  Chunk {c.index + 1} · about {c.tokens} tokens
                  {c.headingPath ? ` · ${c.headingPath}` : ""}
                </p>
                <pre className="font-sans text-sm whitespace-pre-wrap">{c.content}</pre>
              </article>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
