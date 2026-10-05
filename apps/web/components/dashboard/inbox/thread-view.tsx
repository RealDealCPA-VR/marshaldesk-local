"use client"

import type { AgentTurn, ConversationDetail, Message } from "@marshaldesk/shared"
import type { RealtimeEvent } from "@marshaldesk/shared/realtime"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  ArrowLeftIcon,
  ArrowUpIcon,
  BotIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  Undo2Icon,
} from "lucide-react"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { Streamdown } from "streamdown"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { visitorAvatar } from "@/lib/avatars"
import { client, orpc } from "@/lib/orpc/client"
import { useRealtimeRoom } from "@/lib/realtime-client"
import { cn } from "@/lib/utils"
import { useWorkspaceRealtime } from "../workspace-realtime"
import { HANDOFF_REASON, STATE_CLASS, STATE_LABEL, visitorLabel, visitorLocalTime } from "./format"

const SYSTEM_TEXT: Record<string, string> = {
  handoff: "Handed off to you. The agent stopped.",
  closed: "Conversation closed.",
  handed_back: "Handed back to the agent.",
}

export function ThreadView({
  conversationId,
  onBack,
}: {
  conversationId: string
  onBack: () => void
}) {
  const queryClient = useQueryClient()
  const { setActiveConversation } = useWorkspaceRealtime()
  const detailKey = orpc.conversations.get.queryKey({ input: { id: conversationId } })
  const { data, isPending, error } = useQuery(
    orpc.conversations.get.queryOptions({ input: { id: conversationId } }),
  )
  const [streaming, setStreaming] = useState<{ id: string; text: string } | null>(null)
  const [visitorTyping, setVisitorTyping] = useState(false)
  const [thinking, setThinking] = useState(false)
  const [draft, setDraft] = useState("")
  const scrollRef = useRef<HTMLDivElement>(null)
  const typingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const sendTypingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // Animate arrivals, not page loads: messages present on first render stay still.
  const [initialIds, setInitialIds] = useState<Set<string> | null>(null)

  useEffect(() => {
    setActiveConversation(conversationId)
    return () => setActiveConversation(null)
  }, [conversationId, setActiveConversation])

  const markRead = useCallback(() => {
    void client.conversations.markRead({ id: conversationId }).catch(() => {})
  }, [conversationId])

  useEffect(() => {
    if (data?.unreadCount) markRead()
  }, [data?.unreadCount, markRead])

  const onEvent = useCallback(
    (event: RealtimeEvent) => {
      switch (event.type) {
        case "message.created": {
          const m = { ...event.message, createdAt: new Date(event.message.createdAt) } as Message
          queryClient.setQueryData<ConversationDetail>(detailKey, (old) =>
            old && !old.messages.some((x) => x.id === m.id)
              ? { ...old, messages: [...old.messages, m] }
              : old,
          )
          if (m.role === "agent") {
            setStreaming(null)
            setThinking(false)
            // Pull the agent turn for "how the agent handled this".
            void queryClient.invalidateQueries({ queryKey: detailKey })
          }
          if (m.role === "system") void queryClient.invalidateQueries({ queryKey: detailKey })
          if (m.role === "visitor") {
            setVisitorTyping(false)
            if (document.visibilityState === "visible") markRead()
          }
          break
        }
        case "message.delta":
          setThinking(false)
          setStreaming({ id: event.streamId, text: event.text })
          break
        case "message.stream_aborted":
          setStreaming((s) => (s?.id === event.streamId ? null : s))
          void queryClient.invalidateQueries({ queryKey: detailKey })
          break
        case "conversation.updated":
          queryClient.setQueryData<ConversationDetail>(detailKey, (old) =>
            old ? { ...old, state: event.state } : old,
          )
          void queryClient.invalidateQueries({ queryKey: detailKey })
          break
        case "agent.thinking":
          setThinking(event.active)
          if (!event.active) void queryClient.invalidateQueries({ queryKey: detailKey })
          break
        case "typing":
          if (event.from === "visitor") {
            setVisitorTyping(event.active)
            clearTimeout(typingTimer.current)
            if (event.active) typingTimer.current = setTimeout(() => setVisitorTyping(false), 5000)
          }
          break
      }
    },
    [queryClient, detailKey, markRead],
  )

  const { send: sendRealtime } = useRealtimeRoom({
    key: conversationId,
    getTicket: () => client.realtime.ticket({ room: "conversation", id: conversationId }),
    onEvent,
    onReconnect: () => void queryClient.invalidateQueries({ queryKey: detailKey }),
  })

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [data?.messages.length, streaming?.text, visitorTyping, thinking])

  const reply = useMutation({
    mutationFn: (body: string) => client.conversations.reply({ id: conversationId, body }),
    onSuccess: (m) => {
      queryClient.setQueryData<ConversationDetail>(detailKey, (old) =>
        old && !old.messages.some((x) => x.id === m.id)
          ? { ...old, messages: [...old.messages, m], state: "human" }
          : old,
      )
    },
    onError: (err) => toast.error(err.message),
  })
  const handBack = useMutation({
    mutationFn: () => client.conversations.handBack({ id: conversationId }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: detailKey }),
  })
  const close = useMutation({
    mutationFn: () => client.conversations.close({ id: conversationId }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: detailKey }),
  })

  function submit() {
    const body = draft.trim()
    if (!body) return
    setDraft("")
    sendRealtime({ type: "typing", active: false })
    reply.mutate(body)
  }

  if (error)
    return (
      <div className="grid flex-1 place-items-center p-6 text-sm text-muted-foreground">
        Conversation not found.
      </div>
    )
  if (isPending || !data) {
    return (
      <div className="flex-1 space-y-3 p-6">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-16 w-2/3" />
        <Skeleton className="ml-auto h-16 w-2/3" />
      </div>
    )
  }

  if (!initialIds) setInitialIds(new Set(data.messages.map((m) => m.id)))
  const turnsByVisitorMessage = new Map<string, AgentTurn>(
    data.agentTurns.map((t) => [t.visitorMessageId, t]),
  )
  const closed = data.state === "closed"

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2 border-b px-3 py-2">
          <Button
            variant="ghost"
            size="icon-sm"
            className="md:hidden"
            onClick={onBack}
            aria-label="Back to conversations"
          >
            <ArrowLeftIcon />
          </Button>
          <p className="truncate text-sm font-medium">{visitorLabel(data.visitor)}</p>
          <span
            className={cn(
              "rounded-md border px-1.5 text-[11px] leading-5",
              STATE_CLASS[data.state],
            )}
          >
            {STATE_LABEL[data.state]}
          </span>
          <div className="ml-auto flex items-center gap-1">
            {(data.state === "waiting" || data.state === "human") && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handBack.mutate()}
                      disabled={handBack.isPending}
                    />
                  }
                >
                  <Undo2Icon /> Hand back
                </TooltipTrigger>
                <TooltipContent>Let the agent answer the next covered question</TooltipContent>
              </Tooltip>
            )}
            {!closed && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => close.mutate()}
                      disabled={close.isPending}
                    />
                  }
                >
                  <CircleCheckIcon /> Close
                </TooltipTrigger>
                <TooltipContent>
                  Close. The visitor&apos;s next message starts a new conversation.
                </TooltipContent>
              </Tooltip>
            )}
          </div>
        </div>

        {data.handoffReason && data.state === "waiting" && (
          <p className="border-b bg-muted/40 px-4 py-2 text-xs text-muted-foreground">
            Waiting for you: {HANDOFF_REASON[data.handoffReason] ?? data.handoffReason}
          </p>
        )}

        <div ref={scrollRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-5">
          {data.messages.map((m) => {
            if (m.role === "system") {
              return (
                <p key={m.id} className="text-center text-xs text-muted-foreground">
                  {SYSTEM_TEXT[m.kind] ?? m.body}
                </p>
              )
            }
            const mine = m.role !== "visitor"
            const turn = m.role === "visitor" ? turnsByVisitorMessage.get(m.id) : undefined
            return (
              <div
                key={m.id}
                className={cn(
                  "flex flex-col",
                  mine ? "items-end" : "items-start",
                  initialIds !== null && !initialIds.has(m.id) && "animate-arrive",
                )}
              >
                <div className={cn("flex max-w-[80%] items-end gap-2", mine && "flex-row-reverse")}>
                  {!mine && (
                    // eslint-disable-next-line @next/next/no-img-element -- local data URI
                    <img
                      src={visitorAvatar(data.visitor.id)}
                      alt=""
                      className="size-6 shrink-0 rounded-full"
                    />
                  )}
                  <div
                    className={cn(
                      "rounded-2xl px-3 py-2 text-sm [&_ol]:list-decimal [&_ol]:pl-4 [&_p+p]:mt-2 [&_ul]:list-disc [&_ul]:pl-4",
                      m.role === "visitor" && "rounded-bl-md bg-muted",
                      m.role === "member" && "rounded-br-md bg-primary text-primary-foreground",
                      // Agent and owner messages are distinguishable: an accent border is enough.
                      m.role === "agent" &&
                        "rounded-br-md border border-l-[3px] border-l-state-ai bg-background",
                    )}
                  >
                    {m.role === "agent" && (
                      <p className="mb-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <BotIcon className="size-3" /> {m.authorName ?? "Agent"}
                      </p>
                    )}
                    {m.role === "visitor" ? (
                      <p className="whitespace-pre-wrap">{m.body}</p>
                    ) : (
                      <Streamdown>{m.body}</Streamdown>
                    )}
                  </div>
                </div>
                {turn && <TurnPanel turn={turn} />}
              </div>
            )
          })}
          {streaming ? (
            <div className="flex justify-end">
              <div className="max-w-[80%] rounded-2xl rounded-br-md border border-l-[3px] border-l-state-ai bg-background px-3 py-2 text-sm">
                <p className="mb-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <BotIcon className="size-3" /> Agent is answering
                </p>
                <Streamdown isAnimating>{streaming.text}</Streamdown>
              </div>
            </div>
          ) : thinking ? (
            <p className="text-right text-xs text-muted-foreground">The agent is working on it…</p>
          ) : null}
          {visitorTyping && <p className="text-xs text-muted-foreground">Visitor is typing…</p>}
        </div>

        <div className="border-t p-3">
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            <Textarea
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value)
                sendRealtime({ type: "typing", active: true })
                clearTimeout(sendTypingTimer.current)
                sendTypingTimer.current = setTimeout(
                  () => sendRealtime({ type: "typing", active: false }),
                  2500,
                )
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault()
                  submit()
                }
              }}
              rows={2}
              placeholder={
                closed
                  ? "This conversation is closed."
                  : data.state === "ai"
                    ? "Reply to take over. The agent stops when you do."
                    : data.state === "waiting"
                      ? "The visitor is waiting for your reply"
                      : "Reply to the visitor"
              }
              disabled={closed}
              className="max-h-40 min-h-11 resize-none"
              aria-label="Reply"
            />
            <Button
              type="submit"
              size="icon"
              disabled={closed || !draft.trim() || reply.isPending}
              aria-label="Send reply"
            >
              <ArrowUpIcon />
            </Button>
          </form>
          {!closed && (
            <p className="mt-1.5 hidden text-xs text-muted-foreground sm:block">
              <kbd className="font-sans">Enter</kbd> to send ·{" "}
              <kbd className="font-sans">Shift</kbd>+<kbd className="font-sans">Enter</kbd> for a
              new line
            </p>
          )}
        </div>
      </div>
      <VisitorPanel detail={data} />
    </div>
  )
}

function TurnPanel({ turn }: { turn: AgentTurn }) {
  const outcome: Record<string, string> = {
    answered: "Answered from the knowledge base",
    handoff: "Handed off",
    refused: "Refused: off-topic",
    small_talk: "Small talk, no retrieval",
    abandoned: "Abandoned: a newer message or a person took over",
    error: "Failed, handed off",
  }
  return (
    <Collapsible className="mt-1 max-w-[80%] text-xs">
      <CollapsibleTrigger className="group inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
        <ChevronRightIcon className="size-3 transition-transform group-data-[panel-open]:rotate-90" />
        How the agent handled this
      </CollapsibleTrigger>
      <CollapsibleContent>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg border bg-muted/30 p-3">
          <dt className="text-muted-foreground">Classified as</dt>
          <dd>
            {turn.classification.replace("_", " ")}
            {turn.language ? ` · ${turn.language}` : ""}
          </dd>
          <dt className="text-muted-foreground">Outcome</dt>
          <dd>
            {outcome[turn.outcome] ?? turn.outcome}
            {turn.handoffReason
              ? ` (${HANDOFF_REASON[turn.handoffReason] ?? turn.handoffReason})`
              : ""}
          </dd>
          {turn.topSimilarity != null && (
            <>
              <dt className="text-muted-foreground">Best match</dt>
              <dd>{turn.topSimilarity.toFixed(3)} (needs 0.5)</dd>
            </>
          )}
          {turn.sources.length > 0 && (
            <>
              <dt className="text-muted-foreground">Sources</dt>
              <dd>
                <ul className="space-y-0.5">
                  {turn.sources.map((s) => (
                    <li key={s.chunkId} className={cn(!s.used && "text-muted-foreground")}>
                      {s.similarity.toFixed(3)} · {s.sourceTitle} {s.used ? "" : "(not used)"}
                    </li>
                  ))}
                </ul>
              </dd>
            </>
          )}
          <dt className="text-muted-foreground">Models</dt>
          <dd className="font-mono">
            {Object.entries(turn.models)
              .map(([k, v]) => `${k}: ${v}`)
              .join(", ") || "none"}
          </dd>
          <dt className="text-muted-foreground">Timing</dt>
          <dd className="font-mono">
            {Object.entries(turn.timings)
              .map(([k, v]) => `${k.replace("Ms", "")} ${v}ms`)
              .join(", ")}
          </dd>
          {turn.error && (
            <>
              <dt className="text-muted-foreground">Error</dt>
              <dd className="text-destructive">{turn.error}</dd>
            </>
          )}
        </dl>
      </CollapsibleContent>
    </Collapsible>
  )
}

function VisitorPanel({ detail }: { detail: ConversationDetail }) {
  const v = detail.visitor
  const rows: [string, string | null][] = [
    ["Location", [v.city, v.region, v.country].filter(Boolean).join(", ") || null],
    ["Local time", visitorLocalTime(v.timezone)],
    ["Time zone", v.timezone],
    ["Language", v.language],
    ["Device", v.device],
    ["Browser", v.browser],
    ["System", v.os],
    ["Current page", v.currentPage],
    ["First seen", new Date(v.createdAt).toLocaleString()],
  ]
  return (
    <aside className="hidden w-72 shrink-0 overflow-y-auto border-l p-4 xl:block">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- local data URI */}
        <img src={visitorAvatar(v.id)} alt="" className="size-10 rounded-full" />
        <div>
          <p className="text-sm font-medium">{visitorLabel(v)}</p>
          <p className="text-xs text-muted-foreground">Anonymous visitor</p>
        </div>
      </div>
      <dl className="mt-5 space-y-3 text-sm">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="break-words">{value ?? "Unknown"}</dd>
          </div>
        ))}
      </dl>
    </aside>
  )
}
