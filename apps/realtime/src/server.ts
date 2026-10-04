// Realtime delivery. The local stand-in for PartyServer on Cloudflare.
// Two room kinds, same URLs: /parties/conversation/{id} and /parties/workspace/{id}.
// No database here. Next.js mints a 60-second token, and this server only checks it.
// Browsers may only send "typing". Everything else arrives through POST /publish.
import { createServer, type IncomingMessage } from "node:http"
import { timingSafeEqual } from "node:crypto"
import { WebSocketServer, type WebSocket } from "ws"
import { verifyRealtimeToken } from "@marshaldesk/shared/tokens"
import type { RealtimeClaims, RealtimeEvent, RoomName } from "@marshaldesk/shared/realtime"

const PORT = Number(process.env.PORT ?? 1999)
const PUBLISH_SECRET = process.env.REALTIME_PUBLISH_SECRET ?? ""
if (PUBLISH_SECRET.length < 16)
  throw new Error("REALTIME_PUBLISH_SECRET must be at least 16 characters")
if ((process.env.REALTIME_TOKEN_SECRET ?? "").length < 16)
  throw new Error("REALTIME_TOKEN_SECRET must be at least 16 characters")

type Client = WebSocket & { claims?: RealtimeClaims; alive?: boolean; lastTypingAt?: number }

const rooms = new Map<RoomName, Set<Client>>()
const stats = { published: 0, rejectedConnections: 0, rejectedPublishes: 0 }

function join(room: RoomName, ws: Client) {
  let set = rooms.get(room)
  if (!set) rooms.set(room, (set = new Set()))
  set.add(ws)
}

function leave(room: RoomName, ws: Client) {
  const set = rooms.get(room)
  if (!set) return
  set.delete(ws)
  if (set.size === 0) rooms.delete(room)
}

function broadcast(room: RoomName, event: RealtimeEvent, except?: Client) {
  const set = rooms.get(room)
  if (!set) return 0
  const data = JSON.stringify(event)
  let n = 0
  for (const ws of set) {
    if (ws === except || ws.readyState !== ws.OPEN) continue
    ws.send(data)
    n++
  }
  return n
}

function secretMatches(given: string | undefined) {
  if (!given) return false
  const a = Buffer.from(given)
  const b = Buffer.from(PUBLISH_SECRET)
  return a.length === b.length && timingSafeEqual(a, b)
}

async function readBody(req: IncomingMessage, limit = 256 * 1024) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > limit) throw new Error("body too large")
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks).toString("utf8")
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost")
  if (req.method === "GET" && (url.pathname === "/health" || url.pathname === "/parties/health")) {
    res.writeHead(200, { "content-type": "application/json" })
    res.end(JSON.stringify({ ok: true, rooms: rooms.size, ...stats }))
    return
  }
  if (req.method === "POST" && url.pathname === "/publish") {
    if (!secretMatches(req.headers["x-publish-secret"] as string | undefined)) {
      stats.rejectedPublishes++
      res.writeHead(401).end("unauthorized")
      return
    }
    try {
      const body = JSON.parse(await readBody(req)) as { room?: string; event?: RealtimeEvent }
      if (
        !body.room ||
        !/^(workspace|conversation):[A-Za-z0-9_-]+$/.test(body.room) ||
        !body.event?.type
      ) {
        res.writeHead(400).end("bad request")
        return
      }
      const delivered = broadcast(body.room as RoomName, body.event)
      stats.published++
      res.writeHead(200, { "content-type": "application/json" })
      res.end(JSON.stringify({ delivered }))
    } catch {
      res.writeHead(400).end("bad request")
    }
    return
  }
  res.writeHead(404).end("not found")
})

const wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 })

// The equivalent of onBeforeConnect: reject a bad token before the upgrade completes.
server.on("upgrade", async (req, socket, head) => {
  const url = new URL(req.url ?? "/", "http://localhost")
  const match = /^\/parties\/(workspace|conversation)\/([A-Za-z0-9_-]+)\/?$/.exec(url.pathname)
  const token = url.searchParams.get("token")
  const claims = match && token ? await verifyRealtimeToken(token) : null
  if (!match || !claims || claims.room !== `${match[1]}:${match[2]}`) {
    stats.rejectedConnections++
    socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n")
    socket.destroy()
    return
  }
  wss.handleUpgrade(req, socket, head, (ws: Client) => {
    ws.claims = claims
    ws.alive = true
    join(claims.room, ws)
    wss.emit("connection", ws, req)
  })
})

wss.on("connection", (ws: Client) => {
  const claims = ws.claims!
  ws.on("pong", () => (ws.alive = true))
  ws.on("message", (raw) => {
    let msg: { type?: string; active?: unknown }
    try {
      msg = JSON.parse(raw.toString())
    } catch {
      return
    }
    // Clients may only send typing, and only in a conversation room.
    if (msg.type !== "typing" || !claims.room.startsWith("conversation:")) return
    const now = Date.now()
    if (ws.lastTypingAt && now - ws.lastTypingAt < 300) return
    ws.lastTypingAt = now
    const conversationId = claims.room.slice("conversation:".length)
    broadcast(
      claims.room,
      { type: "typing", conversationId, from: claims.role, active: msg.active === true },
      ws,
    )
  })
  ws.on("close", () => leave(claims.room, ws))
  ws.on("error", () => leave(claims.room, ws))
})

const heartbeat = setInterval(() => {
  for (const ws of wss.clients as Set<Client>) {
    if (!ws.alive) {
      ws.terminate()
      continue
    }
    ws.alive = false
    ws.ping()
  }
}, 30_000)

server.listen(PORT, () => console.log(`[realtime] listening on :${PORT}`))

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    clearInterval(heartbeat)
    wss.close()
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(0), 2000).unref()
  })
}
