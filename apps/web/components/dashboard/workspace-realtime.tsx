"use client"

import type { ConversationSummary, Source } from "@marshaldesk/shared"
import type { RealtimeEvent } from "@marshaldesk/shared/realtime"
import { useQueryClient } from "@tanstack/react-query"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
} from "react"
import { usePathname, useRouter } from "next/navigation"
import { toast } from "sonner"
import { client, orpc } from "@/lib/orpc/client"
import { playChime, useRealtimeRoom } from "@/lib/realtime-client"

// Subscribes to the workspace room for every dashboard page. Realtime events write into
// the TanStack Query cache; they do not trigger a full refetch where the event carries the data.

type Ctx = {
  connected: boolean
  notificationsEnabled: boolean
  /** "default" means the owner has not been asked yet: the inbox offers to turn them on. */
  notificationPermission: NotificationPermission | "unsupported"
  enableNotifications: () => Promise<void>
  subscribe: (fn: (e: RealtimeEvent) => void) => () => void
  /** The conversation open in the inbox, so its messages do not chime. */
  setActiveConversation: (id: string | null) => void
  /** Silence visitor alerts, e.g. while the owner chats in "Test your agent". */
  setVisitorAlertsMuted: (muted: boolean) => void
}

const WorkspaceRealtimeContext = createContext<Ctx | null>(null)

// Notification permission as an external store: it only changes after requestPermission().
const permissionListeners = new Set<() => void>()
function subscribePermission(onChange: () => void) {
  permissionListeners.add(onChange)
  return () => permissionListeners.delete(onChange)
}
const notificationPermission = (): NotificationPermission | "unsupported" =>
  typeof Notification === "undefined" ? "unsupported" : Notification.permission

export function useWorkspaceRealtime() {
  const ctx = useContext(WorkspaceRealtimeContext)
  if (!ctx) throw new Error("useWorkspaceRealtime must be used inside WorkspaceRealtime")
  return ctx
}

export function WorkspaceRealtime({
  workspaceId,
  children,
}: {
  workspaceId: string
  children: React.ReactNode
}) {
  const queryClient = useQueryClient()
  const listeners = useRef(new Set<(e: RealtimeEvent) => void>())
  const activeConversationId = useRef<string | null>(null)
  const alertsMuted = useRef(false)
  const permission = useSyncExternalStore(
    subscribePermission,
    notificationPermission,
    () => "unsupported" as const,
  )
  const notificationsEnabled = permission === "granted"
  const router = useRouter()
  const pathname = usePathname()
  const inInbox = pathname.startsWith("/dashboard/inbox")
  const baseTitle = useRef<string>("")

  const listKey = orpc.conversations.list.key()
  const sourcesKey = orpc.sources.list.queryKey()

  const onEvent = useCallback(
    (event: RealtimeEvent) => {
      for (const fn of listeners.current) fn(event)
      switch (event.type) {
        case "conversation.created":
          void queryClient.invalidateQueries({ queryKey: listKey })
          break
        case "conversation.updated":
          queryClient.setQueriesData<ConversationSummary[]>({ queryKey: listKey }, (old) =>
            old?.map((c) =>
              c.id === event.conversationId
                ? {
                    ...c,
                    state: event.state,
                    unreadCount: event.unreadCount,
                    lastMessageAt: new Date(event.lastMessageAt),
                  }
                : c,
            ),
          )
          // A state change can move a conversation between filters.
          void queryClient.invalidateQueries({ queryKey: listKey, refetchType: "active" })
          break
        case "message.created": {
          const m = event.message
          queryClient.setQueriesData<ConversationSummary[]>({ queryKey: listKey }, (old) =>
            old
              ?.map((c) =>
                c.id === event.conversationId
                  ? {
                      ...c,
                      lastMessage: { ...m, createdAt: new Date(m.createdAt) },
                      lastMessageAt: new Date(m.createdAt),
                    }
                  : c,
              )
              .sort((a, b) => +new Date(b.lastMessageAt) - +new Date(a.lastMessageAt)),
          )
          if (m.role === "visitor") {
            const viewing =
              activeConversationId.current === event.conversationId &&
              document.visibilityState === "visible"
            if (!viewing && !alertsMuted.current) {
              playChime()
              const open = () => router.push(`/dashboard/inbox?c=${event.conversationId}`)
              if (notificationsEnabled && document.visibilityState !== "visible") {
                const n = new Notification("New message from a visitor", {
                  body: m.body.slice(0, 140),
                  tag: event.conversationId,
                })
                n.onclick = () => {
                  window.focus()
                  open()
                }
              } else if (!inInbox) {
                // Elsewhere in the dashboard: a toast that goes straight to the conversation.
                toast("New message from a visitor", {
                  description: m.body.slice(0, 120),
                  action: { label: "Open", onClick: open },
                })
              }
            }
          }
          // The first answered question ticks "Ask your agent a question" on Home.
          if (m.role === "agent") {
            void queryClient.invalidateQueries({ queryKey: orpc.workspace.get.queryKey() })
          }
          break
        }
        case "source.updated":
          queryClient.setQueryData<Source[]>(sourcesKey, (old) =>
            old?.map((s) => (s.id === event.sourceId ? { ...s, status: event.status } : s)),
          )
          void queryClient.invalidateQueries({ queryKey: sourcesKey })
          void queryClient.invalidateQueries({ queryKey: orpc.workspace.get.queryKey() })
          break
        case "workspace.updated":
          void queryClient.invalidateQueries({ queryKey: orpc.workspace.get.queryKey() })
          void queryClient.invalidateQueries({ queryKey: sourcesKey })
          break
      }
    },
    [queryClient, listKey, sourcesKey, notificationsEnabled, inInbox, router],
  )

  const { connected } = useRealtimeRoom({
    key: workspaceId,
    getTicket: () => client.realtime.ticket({ room: "workspace", id: workspaceId }),
    onEvent,
    onReconnect: () => void queryClient.invalidateQueries(),
  })

  // Tab badge: unread conversations in the title.
  useEffect(() => {
    if (!baseTitle.current) baseTitle.current = document.title.replace(/^\(\d+\)\s*/, "")
    const update = () => {
      const lists = queryClient.getQueriesData<ConversationSummary[]>({ queryKey: listKey })
      const unread = new Set<string>()
      for (const [, list] of lists)
        for (const c of list ?? []) if (c.unreadCount > 0) unread.add(c.id)
      const title = document.title.replace(/^\(\d+\)\s*/, "")
      document.title = unread.size ? `(${unread.size}) ${title}` : title
    }
    update()
    return queryClient.getQueryCache().subscribe(update)
  }, [queryClient, listKey])

  const setVisitorAlertsMuted = useCallback((muted: boolean) => {
    alertsMuted.current = muted
  }, [])

  const value: Ctx = {
    connected,
    notificationsEnabled,
    notificationPermission: permission,
    // Browser notifications need a permission prompt, so they are only requested after a click.
    enableNotifications: async () => {
      if (typeof Notification === "undefined") return
      await Notification.requestPermission()
      for (const fn of permissionListeners) fn()
    },
    subscribe: (fn) => {
      listeners.current.add(fn)
      return () => listeners.current.delete(fn)
    },
    setActiveConversation: (id) => {
      activeConversationId.current = id
    },
    setVisitorAlertsMuted,
  }

  return (
    <WorkspaceRealtimeContext.Provider value={value}>{children}</WorkspaceRealtimeContext.Provider>
  )
}
