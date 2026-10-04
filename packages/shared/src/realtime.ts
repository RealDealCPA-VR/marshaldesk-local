// Realtime event types shared by the web app, the realtime server and the jobs service.
// Postgres is saved first, then an event is published. Realtime delivers. It does not store.

export type RoomKind = "workspace" | "conversation"
export type RoomName = `${RoomKind}:${string}`

export function roomName(kind: RoomKind, id: string): RoomName {
  return `${kind}:${id}`
}

export type WireMessage = {
  id: string
  conversationId: string
  role: "visitor" | "agent" | "member" | "system"
  kind: "text" | "handoff" | "closed" | "handed_back"
  body: string
  authorName: string | null
  createdAt: string
}

export type RealtimeEvent =
  | { type: "message.created"; conversationId: string; message: WireMessage; streamId?: string }
  | { type: "message.delta"; conversationId: string; streamId: string; text: string }
  | { type: "message.stream_aborted"; conversationId: string; streamId: string }
  | {
      type: "conversation.updated"
      conversationId: string
      state: "ai" | "waiting" | "human" | "closed"
      lastMessageAt: string
      unreadCount: number
    }
  | { type: "conversation.created"; conversationId: string }
  | {
      type: "typing"
      conversationId: string
      from: "visitor" | "member" | "agent"
      active: boolean
    }
  | { type: "agent.thinking"; conversationId: string; active: boolean }
  | {
      type: "source.updated"
      sourceId: string
      status: "uploaded" | "processing" | "ready" | "failed"
    }
  | { type: "workspace.updated" }

/** The only thing a browser may send over the socket. */
export type ClientEvent = { type: "typing"; active: boolean }

export type RealtimeClaims = {
  room: RoomName
  role: "member" | "visitor"
  sub: string
}
