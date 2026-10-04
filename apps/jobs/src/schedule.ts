// Every 15 minutes: auto-close conversations idle 24 hours, and sweep sources stuck
// in `uploaded` or `processing`.
import { db } from "@marshaldesk/db"
import { IDLE_AUTO_CLOSE_HOURS } from "@marshaldesk/shared/config"
import { publish } from "@marshaldesk/shared/publish"
import { BUCKETS, headObject } from "@marshaldesk/shared/storage"
import { ingestSource } from "./ingest"

const STUCK_AFTER_MS = Number(process.env.JOBS_STUCK_AFTER_MS ?? 10 * 60_000)

export async function autoCloseIdle(now = new Date()) {
  const cutoff = new Date(now.getTime() - IDLE_AUTO_CLOSE_HOURS * 3600_000)
  const idle = await db.conversation.findMany({
    where: { state: { not: "closed" }, lastMessageAt: { lt: cutoff } },
    select: { id: true, workspaceId: true },
    take: 500,
  })
  for (const c of idle) {
    const updated = await db.conversation.updateMany({
      where: { id: c.id, state: { not: "closed" }, lastMessageAt: { lt: cutoff } },
      data: { state: "closed", closedAt: now },
    })
    if (updated.count === 0) continue
    const message = await db.message.create({
      data: { workspaceId: c.workspaceId, conversationId: c.id, role: "system", kind: "closed" },
    })
    const conv = await db.conversation.findUniqueOrThrow({ where: { id: c.id } })
    const wire = {
      id: message.id,
      conversationId: c.id,
      role: "system" as const,
      kind: "closed" as const,
      body: "",
      authorName: null,
      createdAt: message.createdAt.toISOString(),
    }
    const update = {
      type: "conversation.updated" as const,
      conversationId: c.id,
      state: "closed" as const,
      lastMessageAt: conv.lastMessageAt.toISOString(),
      unreadCount: conv.unreadCount,
    }
    await publish("conversation", c.id, {
      type: "message.created",
      conversationId: c.id,
      message: wire,
    })
    await publish("conversation", c.id, update)
    await publish("workspace", c.workspaceId, update)
  }
  if (idle.length) console.log(`[schedule] auto-closed ${idle.length} idle conversation(s)`)
  return idle.length
}

export async function sweepStuckSources(now = new Date()) {
  const cutoff = new Date(now.getTime() - STUCK_AFTER_MS)
  const stuck = await db.source.findMany({
    where: { status: { in: ["uploaded", "processing"] }, updatedAt: { lt: cutoff } },
    take: 100,
  })
  for (const s of stuck) {
    if (s.type !== "raw" && s.storageKey) {
      const head = await headObject(BUCKETS.uploads, s.storageKey).catch(() => null)
      if (!head) {
        await db.source.update({
          where: { id: s.id },
          data: {
            status: s.readyRevision != null ? "ready" : "failed",
            error: "The upload never arrived in storage.",
          },
        })
        await publish("workspace", s.workspaceId, {
          type: "source.updated",
          sourceId: s.id,
          status: "failed",
        })
        continue
      }
    }
    void ingestSource(s.id, "sweeper")
  }
  if (stuck.length) console.log(`[schedule] swept ${stuck.length} stuck source(s)`)
  return stuck.length
}

export function startSchedule() {
  const everyMs = Number(process.env.JOBS_SCHEDULE_MS ?? 15 * 60_000)
  const tick = async () => {
    try {
      await autoCloseIdle()
      await sweepStuckSources()
    } catch (err) {
      console.error("[schedule] tick failed:", (err as Error).message)
    }
  }
  setTimeout(tick, 10_000)
  return setInterval(tick, everyMs)
}
