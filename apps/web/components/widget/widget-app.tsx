"use client"

import type { ConversationState, Message, WidgetConfig } from "@marshaldesk/shared"
import type { RealtimeEvent } from "@marshaldesk/shared/realtime"
import { useCallback, useEffect, useRef, useState } from "react"
import { createWidgetClient } from "@/lib/orpc/client"
import { playChime, useRealtimeRoom } from "@/lib/realtime-client"
import { WidgetView, type WidgetViewMessage } from "./widget-view"

type Status = "booting" | "ready" | "blocked"

function storageGet(key: string) {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}
function storageSet(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    /* storage blocked (private mode, partitioning): token lives in memory for this page */
  }
}

/** The anonymous visitor's token and API client. Lives outside React state. */
class VisitorSession {
  private token: string | null = null
  private readonly key: string
  readonly client: ReturnType<typeof createWidgetClient>
  constructor(workspaceId: string) {
    this.key = `md:vt:${workspaceId}`
    this.client = createWidgetClient(() => this.token)
  }
  savedToken() {
    return this.token ?? storageGet(this.key)
  }
  saveToken(token: string) {
    this.token = token
    storageSet(this.key, token)
  }
  hasToken() {
    return this.token !== null
  }
}

function toView(
  m: Message | (Omit<Message, "createdAt"> & { createdAt: string | Date }),
): WidgetViewMessage {
  return { id: m.id, role: m.role, kind: m.kind, body: m.body, authorName: m.authorName }
}

function postToHost(message: Record<string, unknown>) {
  if (window.parent !== window)
    window.parent.postMessage({ source: "marshaldesk", ...message }, "*")
}

export function WidgetApp({
  workspaceId,
  inline = false,
}: {
  workspaceId: string
  inline?: boolean
}) {
  const [session] = useState(() => new VisitorSession(workspaceId))
  const client = session.client
  const [status, setStatus] = useState<Status>("booting")
  const [config, setConfig] = useState<WidgetConfig | null>(null)
  const [open, setOpenState] = useState(inline)
  const [unread, setUnread] = useState(0)
  const setOpen = useCallback((next: boolean) => {
    setOpenState(next)
    if (next) setUnread(0)
  }, [])
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [state, setState] = useState<ConversationState | null>(null)
  const [messages, setMessages] = useState<WidgetViewMessage[]>([])
  const [streaming, setStreaming] = useState<{ id: string; text: string } | null>(null)
  const [thinking, setThinking] = useState(false)
  const [memberTyping, setMemberTyping] = useState(false)
  const typingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const language = typeof navigator !== "undefined" ? navigator.language : "en"

  // State is only set in the promise callbacks, never synchronously in an effect.
  const boot = useCallback(() => {
    const params = new URLSearchParams(window.location.search)
    const origin =
      params.get("origin") ??
      (document.referrer ? new URL(document.referrer).origin : window.location.origin)
    return client.widget
      .boot({
        workspaceId,
        origin,
        page: params.get("page") ?? undefined,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        language: navigator.language,
        visitorToken: session.savedToken() ?? undefined,
      })
      .then(
        (res) => {
          session.saveToken(res.visitorToken)
          setConfig(res.config)
          setConversationId(res.conversationId)
          setState(res.state)
          setMessages(res.messages.map(toView))
          setStatus("ready")
          postToHost({ type: "ready", position: res.config.position })
        },
        () => {
          setStatus("blocked")
          postToHost({ type: "blocked" })
        },
      )
  }, [client, session, workspaceId])

  useEffect(() => {
    // The iframe must be transparent so only the launcher and panel show on the host page.
    document.documentElement.style.background = "transparent"
    document.body.style.background = "transparent"
    document.documentElement.style.colorScheme = "normal"
    void boot()
  }, [boot])

  useEffect(() => {
    postToHost({ type: "resize", open })
  }, [open])

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window.parent || e.data?.source !== "marshaldesk-host") return
      if (e.data.type === "page" && typeof e.data.page === "string" && session.hasToken()) {
        void client.widget.pageView({ page: e.data.page.slice(0, 2000) }).catch(() => {})
      }
      if (e.data.type === "open") setOpen(true)
    }
    window.addEventListener("message", onMessage)
    return () => window.removeEventListener("message", onMessage)
  }, [client, session, setOpen])

  const upsert = useCallback((m: WidgetViewMessage) => {
    setMessages((prev) => {
      if (prev.some((p) => p.id === m.id)) return prev
      // Replace the optimistic copy of a visitor message.
      if (m.role === "visitor") {
        const i = prev.findIndex((p) => p.pending && p.body === m.body)
        if (i >= 0) return [...prev.slice(0, i), m, ...prev.slice(i + 1)]
      }
      return [...prev, m]
    })
  }, [])

  const onEvent = (event: RealtimeEvent) => {
    switch (event.type) {
      case "message.created": {
        upsert(toView(event.message))
        // A reply while the panel is minimized shows a count on the launcher.
        if (!open && (event.message.role === "agent" || event.message.role === "member")) {
          setUnread((n) => n + 1)
        }
        if (event.message.role === "agent") {
          setStreaming(null)
          setThinking(false)
        }
        if (event.message.role === "member") {
          setMemberTyping(false)
          // Owner replies while the visitor's tab is in the background: play a sound.
          if (document.hidden || !open) playChime()
        }
        break
      }
      case "message.delta":
        setThinking(false)
        setStreaming({ id: event.streamId, text: event.text })
        break
      case "message.stream_aborted":
        setStreaming((s) => (s?.id === event.streamId ? null : s))
        break
      case "conversation.updated":
        setState(event.state)
        break
      case "agent.thinking":
        setThinking(event.active)
        break
      case "typing":
        if (event.from === "member") {
          setMemberTyping(event.active)
          clearTimeout(typingTimer.current)
          if (event.active) typingTimer.current = setTimeout(() => setMemberTyping(false), 5000)
        }
        break
    }
  }

  const { send: sendRealtime } = useRealtimeRoom({
    key: conversationId,
    getTicket: () => client.widget.ticket({ conversationId: conversationId! }),
    onEvent,
    onReconnect: () => void boot(),
  })

  async function send(text: string) {
    const tempId = `tmp-${Date.now()}`
    const startsNew = state === "closed"
    setMessages((prev) => [
      ...(startsNew ? [] : prev),
      { id: tempId, role: "visitor", kind: "text", body: text, authorName: null, pending: true },
    ])
    try {
      const res = await client.widget.send({ body: text })
      setConversationId(res.conversationId)
      setState(res.state)
      setMessages((prev) => {
        const withoutTemp = prev.filter((m) => m.id !== tempId)
        if (withoutTemp.some((m) => m.id === res.message.id)) return withoutTemp
        return [...withoutTemp, toView(res.message)]
      })
      if (res.state === "ai") setThinking(true)
    } catch {
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, pending: false, failed: true } : m)),
      )
    }
  }

  async function requestHuman() {
    const res = await client.widget.requestHuman().catch(() => null)
    if (!res?.state) return
    setState(res.state)
    // Pick up the conversation (and its handoff notice) if this started a new one.
    if (res.conversationId !== conversationId) void boot()
  }

  if (status !== "ready" || !config) return null

  return (
    <WidgetView
      variant={inline ? "inline" : "frame"}
      config={config}
      open={open}
      onOpenChange={setOpen}
      messages={messages}
      state={state}
      streamingText={streaming?.text}
      agentThinking={thinking}
      memberTyping={memberTyping}
      language={language}
      onSend={send}
      onTyping={(active) => sendRealtime({ type: "typing", active })}
      onRequestHuman={requestHuman}
      unreadCount={unread}
      onEscape={() => postToHost({ type: "close" })}
    />
  )
}
