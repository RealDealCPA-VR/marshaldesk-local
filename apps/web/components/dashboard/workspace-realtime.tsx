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
import { client, orpc } from "@/lib/orpc/client"
import { playChime, useRealtimeRoom } from "@/lib/realtime-client"

// Subscribes to the workspace room for every dashboard page. Realtime events write into
// the TanStack Query cache; they do not trigger a full refetch where the event carries the data.

type Ctx = {
  connected: boolean
  notificationsEnabled: boolean
  enableNotifications: () => Promise<void>
  subscribe: (fn: (e: RealtimeEvent) => void) => () => void
  /** The conversation open in the inbox, so its messages do not chime. */
  setActiveConversation: (id: string | null) => void
}

const WorkspaceRealtimeContext = createContext<Ctx | null>(null)

// Notification permission as an external store: it only changes after requestPermission().
const permissionListeners = new Set<() => void>()
function subscribePermission(onChange: () => void) {
  permissionListeners.add(onChange)
  return () => permissionListeners.delete(onChange)
}
const notificationsGranted = () =>
  typeof Notification !== "undefined" && Notification.permission === "granted"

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
  const notificationsEnabled = useSyncExternalStore(
    subscribePermission,
    notificationsGranted,
    () => false,
  )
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
            if (!viewing) {
              playChime()
              if (notificationsEnabled && document.visibilityState !== "visible") {
                new Notification("New message", {
                  body: m.body.slice(0, 140),
                  tag: event.conversationId,
                })
              }
            }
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
    [queryClient, listKey, sourcesKey, notificationsEnabled],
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

  const value: Ctx = {
    connected,
    notificationsEnabled,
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
  }

  return (
    <WorkspaceRealtimeContext.Provider value={value}>{children}</WorkspaceRealtimeContext.Provider>
  )
}
