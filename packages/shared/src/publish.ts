// Server-side publish to the realtime service. Always called after the Postgres write.
// A failed publish is logged and never fails the caller's write.
import type { RealtimeEvent, RoomKind } from "./realtime"
import { roomName } from "./realtime"

export async function publish(kind: RoomKind, id: string, event: RealtimeEvent): Promise<void> {
  const base = (process.env.REALTIME_INTERNAL_URL ?? "http://localhost:1999").replace(/\/$/, "")
  const secret = process.env.REALTIME_PUBLISH_SECRET ?? ""
  try {
    const res = await fetch(`${base}/publish`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-publish-secret": secret },
      body: JSON.stringify({ room: roomName(kind, id), event }),
      signal: AbortSignal.timeout(3000),
    })
    if (!res.ok) console.warn(`[publish] ${kind}:${id} ${event.type} -> ${res.status}`)
  } catch (err) {
    console.warn(`[publish] ${kind}:${id} ${event.type} failed:`, (err as Error).message)
  }
}
