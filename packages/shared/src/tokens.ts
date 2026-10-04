import { SignJWT, jwtVerify } from "jose"
import type { RealtimeClaims, RoomName } from "./realtime"

const enc = new TextEncoder()

function key(secret: string | undefined, name: string) {
  if (!secret || secret.length < 16)
    throw new Error(`${name} must be set to at least 16 characters`)
  return enc.encode(secret)
}

// ---- Visitor token: identifies an anonymous visitor of one workspace. ----

export type VisitorClaims = { visitorId: string; workspaceId: string }

export async function signVisitorToken(
  claims: VisitorClaims,
  secret = process.env.VISITOR_TOKEN_SECRET,
) {
  return new SignJWT({ wid: claims.workspaceId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.visitorId)
    .setAudience("marshaldesk:visitor")
    .setIssuedAt()
    .setExpirationTime("365d")
    .sign(key(secret, "VISITOR_TOKEN_SECRET"))
}

export async function verifyVisitorToken(
  token: string,
  secret = process.env.VISITOR_TOKEN_SECRET,
): Promise<VisitorClaims | null> {
  try {
    const { payload } = await jwtVerify(token, key(secret, "VISITOR_TOKEN_SECRET"), {
      audience: "marshaldesk:visitor",
    })
    if (typeof payload.sub !== "string" || typeof payload.wid !== "string") return null
    return { visitorId: payload.sub, workspaceId: payload.wid }
  } catch {
    return null
  }
}

// ---- Realtime token: 60 seconds, one room. The realtime server has no database. ----

export async function signRealtimeToken(
  claims: RealtimeClaims,
  secret = process.env.REALTIME_TOKEN_SECRET,
) {
  return new SignJWT({ room: claims.room, role: claims.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setAudience("marshaldesk:realtime")
    .setIssuedAt()
    .setExpirationTime("60s")
    .sign(key(secret, "REALTIME_TOKEN_SECRET"))
}

export async function verifyRealtimeToken(
  token: string,
  secret = process.env.REALTIME_TOKEN_SECRET,
): Promise<RealtimeClaims | null> {
  try {
    const { payload } = await jwtVerify(token, key(secret, "REALTIME_TOKEN_SECRET"), {
      audience: "marshaldesk:realtime",
    })
    const room = payload.room
    const role = payload.role
    if (typeof room !== "string" || typeof payload.sub !== "string") return null
    if (role !== "member" && role !== "visitor") return null
    if (!/^(workspace|conversation):[A-Za-z0-9_-]+$/.test(room)) return null
    return { room: room as RoomName, role, sub: payload.sub }
  } catch {
    return null
  }
}
