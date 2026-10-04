// The `jobs` service. Local stand-in for the Neon Function of the same name.
//   POST /storage-trigger      object created in `uploads/workspaces/...` (MinIO webhook)
//   POST /ingest/text          the web app, after a raw-text source is created
//   POST /ingest/source        the web app, on retry
//   POST /suggested-questions  the web app, after a source is deleted
//   schedule, every 15 min     auto-close idle conversations, sweep stuck sources
import { createServer, type IncomingMessage } from "node:http"
import { timingSafeEqual } from "node:crypto"
import { BUCKETS } from "@marshaldesk/shared/storage"
import { ingestByStorageKey, ingestSource } from "./ingest"
import { autoCloseIdle, startSchedule, sweepStuckSources } from "./schedule"
import { initStorageWithRetry } from "./storage-init"
import { regenerateSuggestedQuestions } from "./suggest"

const PORT = Number(process.env.PORT ?? 4100)
const SECRET = process.env.JOBS_SECRET ?? ""
if (SECRET.length < 16) throw new Error("JOBS_SECRET must be at least 16 characters")

function authorized(req: IncomingMessage) {
  const header =
    (req.headers["x-jobs-secret"] as string | undefined) ??
    (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "")
  if (!header) return false
  const a = Buffer.from(header)
  const b = Buffer.from(SECRET)
  return a.length === b.length && timingSafeEqual(a, b)
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  for await (const c of req) chunks.push(c as Buffer)
  const text = Buffer.concat(chunks).toString("utf8")
  return text ? (JSON.parse(text) as Record<string, unknown>) : {}
}

type S3Event = {
  Records?: { eventName?: string; s3?: { bucket?: { name?: string }; object?: { key?: string } } }[]
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost")
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json" })
    res.end(JSON.stringify(body))
  }
  if (req.method === "GET" && url.pathname === "/health") return send(200, { ok: true })
  if (req.method !== "POST") return send(404, { error: "not found" })
  if (!authorized(req)) return send(401, { error: "unauthorized" })

  try {
    const body = await readJson(req)
    switch (url.pathname) {
      case "/storage-trigger": {
        const records = (body as S3Event).Records ?? []
        for (const r of records) {
          const bucket = r.s3?.bucket?.name
          const key = r.s3?.object?.key
            ? decodeURIComponent(r.s3.object.key.replace(/\+/g, " "))
            : undefined
          if (bucket !== BUCKETS.uploads || !key?.startsWith("workspaces/")) continue
          if (!r.eventName?.startsWith("s3:ObjectCreated")) continue
          void ingestByStorageKey(key).catch((err) =>
            console.error("[trigger]", (err as Error).message),
          )
        }
        return send(200, { accepted: records.length })
      }
      case "/ingest/text":
      case "/ingest/source": {
        const sourceId = String(body.sourceId ?? "")
        if (!sourceId) return send(400, { error: "sourceId required" })
        void ingestSource(sourceId, url.pathname).catch((err) =>
          console.error("[ingest]", (err as Error).message),
        )
        return send(202, { accepted: true })
      }
      case "/suggested-questions": {
        const workspaceId = String(body.workspaceId ?? "")
        if (!workspaceId) return send(400, { error: "workspaceId required" })
        await regenerateSuggestedQuestions(workspaceId)
        return send(200, { ok: true })
      }
      case "/run/auto-close":
        return send(200, { closed: await autoCloseIdle() })
      case "/run/sweep":
        return send(200, { swept: await sweepStuckSources() })
      default:
        return send(404, { error: "not found" })
    }
  } catch (err) {
    console.error("[jobs]", err)
    return send(500, { error: (err as Error).message })
  }
})

server.listen(PORT, () => console.log(`[jobs] listening on :${PORT}`))
initStorageWithRetry().catch((err) => {
  console.error(err)
  process.exit(1)
})
const timer = startSchedule()

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    clearInterval(timer)
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(0), 2000).unref()
  })
}
