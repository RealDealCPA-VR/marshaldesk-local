// Ingest: parse, chunk, embed, store. Triggers are at-least-once, so ingest is idempotent:
// claim a revision, and only swap chunks in if that revision is still the latest.
// A failed ingest keeps the previous ready version answering.
import { db, insertChunks } from "@marshaldesk/db"
import { embed } from "@marshaldesk/shared/ai"
import { chunkText } from "@marshaldesk/shared/chunker"
import { publish } from "@marshaldesk/shared/publish"
import { BUCKETS, getObjectBytes } from "@marshaldesk/shared/storage"
import { extractText, getDocumentProxy } from "unpdf"
import { scheduleSuggestedQuestions } from "./suggest"

const inFlight = new Map<string, Promise<void>>()

/** Coalesce duplicate trigger deliveries for the same source that arrive while one run is active. */
export function ingestSource(sourceId: string, reason: string): Promise<void> {
  const running = inFlight.get(sourceId)
  if (running) return running
  const p = runIngest(sourceId, reason).finally(() => inFlight.delete(sourceId))
  inFlight.set(sourceId, p)
  return p
}

export async function ingestByStorageKey(key: string) {
  const source = await db.source.findUnique({ where: { storageKey: key }, select: { id: true } })
  if (!source) {
    console.warn(`[ingest] no source row for object ${key}`)
    return
  }
  await ingestSource(source.id, "storage-trigger")
}

async function parse(source: { type: string; storageKey: string | null; rawText: string | null }) {
  if (source.type === "raw") return source.rawText ?? ""
  if (!source.storageKey) throw new Error("Source has no file")
  const bytes = await getObjectBytes(BUCKETS.uploads, source.storageKey)
  if (source.type === "pdf") {
    const pdf = await getDocumentProxy(bytes)
    const { text } = await extractText(pdf, { mergePages: true })
    return text
  }
  return new TextDecoder("utf-8").decode(bytes).replace(/^﻿/, "")
}

async function runIngest(sourceId: string, reason: string) {
  const claimed = await db.$queryRawUnsafe<{ revision: number; workspaceId: string }[]>(
    `UPDATE "source" SET "revision" = "revision" + 1, "status" = 'processing', "updatedAt" = now()
      WHERE "id" = $1 RETURNING "revision", "workspaceId"`,
    sourceId,
  )
  const claim = claimed[0]
  if (!claim) return
  const { revision, workspaceId } = claim
  const started = Date.now()
  console.log(`[ingest] ${sourceId} rev ${revision} start (${reason})`)
  await publish("workspace", workspaceId, {
    type: "source.updated",
    sourceId,
    status: "processing",
  })

  try {
    const source = await db.source.findUniqueOrThrow({ where: { id: sourceId } })
    const text = (await parse(source)).trim()
    if (!text) throw new Error("No readable text found in this source.")

    const chunks = chunkText(text, { title: source.title })
    if (chunks.length === 0) throw new Error("No readable text found in this source.")
    const vectors = await embed(chunks.map((c) => c.content))

    const swapped = await db.$transaction(
      async (tx) => {
        const current = await tx.$queryRawUnsafe<{ revision: number }[]>(
          `SELECT "revision" FROM "source" WHERE "id" = $1 FOR UPDATE`,
          sourceId,
        )
        if (current[0]?.revision !== revision) return false
        await insertChunks(tx, {
          workspaceId,
          sourceId,
          revision,
          chunks: chunks.map((c, i) => ({ ...c, embedding: vectors[i]! })),
        })
        await tx.$executeRawUnsafe(
          `DELETE FROM "chunk" WHERE "sourceId" = $1 AND "revision" <> $2`,
          sourceId,
          revision,
        )
        await tx.source.update({
          where: { id: sourceId },
          data: {
            status: "ready",
            readyRevision: revision,
            chunkCount: chunks.length,
            error: null,
          },
        })
        return true
      },
      { timeout: 60_000 },
    )

    if (!swapped) {
      console.log(`[ingest] ${sourceId} rev ${revision} superseded by a newer revision`)
      return
    }
    console.log(
      `[ingest] ${sourceId} rev ${revision} ready: ${chunks.length} chunks in ${Date.now() - started}ms`,
    )
    await publish("workspace", workspaceId, { type: "source.updated", sourceId, status: "ready" })
    scheduleSuggestedQuestions(workspaceId)
  } catch (err) {
    const message = (err as Error).message.slice(0, 500)
    console.error(`[ingest] ${sourceId} rev ${revision} failed: ${message}`)
    const source = await db.source.findUnique({ where: { id: sourceId } })
    if (!source || source.revision !== revision) return
    // A source that answered before keeps answering from its previous version.
    const status = source.readyRevision != null ? "ready" : "failed"
    await db.source.update({ where: { id: sourceId }, data: { status, error: message } })
    await publish("workspace", workspaceId, { type: "source.updated", sourceId, status })
  }
}
