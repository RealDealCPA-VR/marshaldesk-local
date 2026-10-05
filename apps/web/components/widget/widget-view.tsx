"use client"

import { ArrowUpIcon, ChevronDownIcon, MessageCircleIcon, UserRoundIcon } from "lucide-react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { Streamdown } from "streamdown"
import { cn } from "@/lib/utils"
import { readableOn, widgetCopy } from "./copy"

export type WidgetViewConfig = {
  name: string
  agentName: string
  greeting: string
  color: string
  position: "left" | "right"
  agentAvatarUrl: string | null
  agentActive: boolean
  suggestedQuestions: string[]
}

export type WidgetViewMessage = {
  id: string
  role: "visitor" | "agent" | "member" | "system"
  kind: "text" | "handoff" | "closed" | "handed_back"
  body: string
  authorName: string | null
  pending?: boolean
  failed?: boolean
}

export type WidgetViewProps = {
  config: WidgetViewConfig
  open: boolean
  onOpenChange: (open: boolean) => void
  messages: WidgetViewMessage[]
  state: "ai" | "waiting" | "human" | "closed" | null
  streamingText?: string | null
  agentThinking?: boolean
  memberTyping?: boolean
  language?: string | null
  onSend?: (text: string) => void
  onTyping?: (active: boolean) => void
  onRequestHuman?: () => void
  /** Inline mode: Escape asks the host (the dashboard) to close the panel. */
  onEscape?: () => void
  /** Replies that arrived while the panel was minimized; shown on the launcher. */
  unreadCount?: number
  /** "frame": fills the iframe. "preview": sits inside a dashboard card. "inline": an always-open panel (dashboard test chat). */
  variant: "frame" | "preview" | "inline"
}

function AgentAvatar({ config, size = 28 }: { config: WidgetViewConfig; size?: number }) {
  if (config.agentAvatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- avatars come from the storage origin
      <img
        src={config.agentAvatarUrl}
        alt=""
        width={size}
        height={size}
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    )
  }
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full text-xs font-medium"
      style={{
        width: size,
        height: size,
        background: config.color,
        color: readableOn(config.color),
      }}
    >
      {config.agentName.slice(0, 1).toUpperCase()}
    </span>
  )
}

function TypingDots() {
  return (
    <span className="inline-flex items-center gap-1 py-1" aria-label="typing">
      <span className="typing-dot size-1.5 rounded-full bg-current" />
      <span className="typing-dot size-1.5 rounded-full bg-current [animation-delay:150ms]" />
      <span className="typing-dot size-1.5 rounded-full bg-current [animation-delay:300ms]" />
    </span>
  )
}

export function WidgetView(props: WidgetViewProps) {
  const { config, open, onOpenChange, messages, state, variant } = props
  const copy = widgetCopy(props.language)
  const [draft, setDraft] = useState("")
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onColor = readableOn(config.color)
  const side = config.position === "left" ? "left-0 items-start" : "right-0 items-end"
  const hasVisitorMessages = messages.some((m) => m.role === "visitor")
  // Animate arrivals, not page loads.
  const [initialIds] = useState(() => new Set(messages.map((m) => m.id)))
  const arrive = (id: string) =>
    variant !== "preview" && !initialIds.has(id) ? "animate-arrive" : ""
  const inline = variant === "inline"

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, props.streamingText, props.agentThinking, props.memberTyping, open])

  useEffect(() => {
    if (open && variant !== "preview") inputRef.current?.focus()
  }, [open, variant])

  function submit(text = draft) {
    const value = text.trim()
    if (!value || !props.onSend) return
    props.onSend(value)
    setDraft("")
    props.onTyping?.(false)
  }

  function handleDraft(value: string) {
    setDraft(value)
    if (!props.onTyping) return
    props.onTyping(true)
    if (typingTimer.current) clearTimeout(typingTimer.current)
    typingTimer.current = setTimeout(() => props.onTyping?.(false), 2500)
  }

  const container =
    variant === "frame"
      ? "fixed inset-0 flex flex-col justify-end p-3 sm:p-4"
      : variant === "inline"
        ? "fixed inset-0 flex flex-col"
        : "absolute inset-0 flex flex-col justify-end p-3"

  return (
    <div className={cn(container, side, "pointer-events-none")} data-widget-root>
      {(open || inline) && (
        <section
          className={cn(
            "pointer-events-auto flex w-full flex-col overflow-hidden bg-white text-[#0a0a0a]",
            inline ? "h-full" : "animate-arrive mb-3 rounded-2xl border border-black/10 shadow-2xl",
            variant === "frame" && "h-[calc(100%-84px)] max-h-[640px] sm:w-[380px]",
            variant === "preview" && "h-[calc(100%-76px)] max-w-[360px]",
          )}
          aria-label={`Chat with ${config.name}`}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return
            if (variant === "frame") onOpenChange(false)
            else if (inline) props.onEscape?.()
          }}
        >
          <header
            className="flex items-center gap-3 px-4 py-3"
            style={{ background: config.color, color: onColor }}
          >
            <AgentAvatar config={config} size={32} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{config.name}</p>
              <p className="truncate text-xs opacity-80">
                {state === "waiting"
                  ? copy.waiting
                  : state === "human"
                    ? copy.team
                    : config.agentActive
                      ? config.agentName
                      : copy.team}
              </p>
            </div>
            {!inline && (
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="grid size-8 place-items-center rounded-full opacity-80 hover:opacity-100"
                aria-label="Minimize chat"
              >
                <ChevronDownIcon className="size-5" />
              </button>
            )}
          </header>

          <div
            ref={scrollRef}
            className="flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4"
          >
            <div className="flex items-end gap-2">
              <AgentAvatar config={config} size={24} />
              <div className="max-w-[85%] rounded-2xl rounded-bl-md bg-neutral-100 px-3 py-2 text-sm">
                {config.greeting}
              </div>
            </div>

            {messages.map((m) => {
              if (m.role === "system") {
                const text =
                  m.kind === "handoff"
                    ? copy.handoff
                    : m.kind === "closed"
                      ? copy.closed
                      : m.kind === "handed_back"
                        ? copy.handedBack
                        : m.body
                return (
                  <p
                    key={m.id}
                    className={cn("px-6 text-center text-xs text-neutral-500", arrive(m.id))}
                  >
                    {text}
                  </p>
                )
              }
              if (m.role === "visitor") {
                return (
                  <div key={m.id} className={cn("flex justify-end", arrive(m.id))}>
                    <div
                      className={cn(
                        "max-w-[85%] rounded-2xl rounded-br-md px-3 py-2 text-sm whitespace-pre-wrap",
                        m.pending && "opacity-70",
                      )}
                      style={{ background: config.color, color: onColor }}
                    >
                      {m.body}
                      {m.failed && (
                        <span className="mt-1 block text-xs opacity-80">{copy.error}</span>
                      )}
                    </div>
                  </div>
                )
              }
              return (
                <div key={m.id} className={cn("flex items-end gap-2", arrive(m.id))}>
                  {m.role === "agent" ? (
                    <AgentAvatar config={config} size={24} />
                  ) : (
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-neutral-900 text-white">
                      <UserRoundIcon className="size-3.5" />
                    </span>
                  )}
                  <div className="max-w-[85%]">
                    {m.role === "member" && m.authorName && (
                      <p className="mb-0.5 text-xs text-neutral-500">{m.authorName}</p>
                    )}
                    <div className="rounded-2xl rounded-bl-md bg-neutral-100 px-3 py-2 text-sm [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-4 [&_p+p]:mt-2 [&_ul]:list-disc [&_ul]:pl-4">
                      <Streamdown>{m.body}</Streamdown>
                    </div>
                  </div>
                </div>
              )
            })}

            {props.streamingText ? (
              <div className="flex items-end gap-2">
                <AgentAvatar config={config} size={24} />
                <div className="max-w-[85%] rounded-2xl rounded-bl-md bg-neutral-100 px-3 py-2 text-sm [&_ol]:list-decimal [&_ol]:pl-4 [&_ul]:list-disc [&_ul]:pl-4">
                  <Streamdown isAnimating>{props.streamingText}</Streamdown>
                </div>
              </div>
            ) : props.agentThinking || props.memberTyping ? (
              <div className="flex items-end gap-2 text-neutral-500">
                <AgentAvatar config={config} size={24} />
                <div className="rounded-2xl rounded-bl-md bg-neutral-100 px-3 py-2">
                  <TypingDots />
                </div>
              </div>
            ) : null}

            {!hasVisitorMessages && config.agentActive && config.suggestedQuestions.length > 0 && (
              <div className="flex flex-col items-end gap-2 pt-1">
                {config.suggestedQuestions.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => submit(q)}
                    className="w-fit max-w-[85%] rounded-xl border px-3 py-1.5 text-left text-sm leading-snug transition-colors hover:bg-neutral-50"
                    style={{ borderColor: `${config.color}55`, color: "#0a0a0a" }}
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-black/5 px-3 pt-2 pb-3">
            {(state === "ai" || state === null) && config.agentActive && props.onRequestHuman && (
              <button
                type="button"
                onClick={props.onRequestHuman}
                className="mb-2 text-xs text-neutral-500 underline-offset-4 hover:text-neutral-900 hover:underline"
              >
                {copy.talkToPerson}
              </button>
            )}
            <form
              className="flex items-end gap-2 rounded-xl border border-black/10 bg-white px-3 py-2 focus-within:border-black/25"
              onSubmit={(e) => {
                e.preventDefault()
                submit()
              }}
            >
              <textarea
                ref={inputRef}
                rows={1}
                value={draft}
                onChange={(e) => handleDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault()
                    submit()
                  }
                }}
                placeholder={copy.placeholder}
                maxLength={4000}
                className="max-h-28 min-h-6 flex-1 resize-none bg-transparent text-sm outline-none placeholder:text-neutral-400"
                aria-label={copy.placeholder}
                disabled={!props.onSend}
              />
              <button
                type="submit"
                disabled={!draft.trim() || !props.onSend}
                className="grid size-7 shrink-0 place-items-center rounded-full disabled:opacity-30"
                style={{ background: config.color, color: onColor }}
                aria-label={copy.send}
              >
                <ArrowUpIcon className="size-4" />
              </button>
            </form>
          </div>
        </section>
      )}

      {!inline && (
        <button
          type="button"
          onClick={() => onOpenChange(!open)}
          className="pointer-events-auto relative grid size-14 shrink-0 place-items-center rounded-full shadow-lg transition-transform active:scale-95"
          style={{ background: config.color, color: onColor }}
          aria-label={
            open
              ? "Close chat"
              : props.unreadCount
                ? `Chat with ${config.name}, ${props.unreadCount} new`
                : `Chat with ${config.name}`
          }
        >
          {open ? <ChevronDownIcon className="size-6" /> : <MessageCircleIcon className="size-6" />}
          {!open && props.unreadCount ? (
            <span className="absolute -top-0.5 -right-0.5 grid h-5 min-w-5 place-items-center rounded-full border-2 border-white bg-red-600 px-1 text-[11px] font-semibold text-white">
              {props.unreadCount > 9 ? "9+" : props.unreadCount}
            </span>
          ) : null}
        </button>
      )}
    </div>
  )
}
