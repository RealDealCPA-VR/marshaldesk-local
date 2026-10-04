import { db } from "@marshaldesk/db"
import { getSessionCookie } from "better-auth/cookies"
import { NextResponse, type NextRequest } from "next/server"
import { frameAncestors } from "@/lib/domains"

// 1. /dashboard and /onboarding: optimistic cookie check. Pages still verify the session.
// 2. /widget/{workspaceId}: frame-ancestors CSP from the workspace's allowed domains,
//    so the browser refuses to render the widget on a domain that is not allowed.

const cspCache = new Map<string, { value: string; at: number }>()

async function widgetCsp(workspaceId: string) {
  const hit = cspCache.get(workspaceId)
  if (hit && Date.now() - hit.at < 15_000) return hit.value
  const ws = await db.workspace.findUnique({
    where: { id: workspaceId },
    select: { allowedDomains: true },
  })
  const value = `frame-ancestors ${ws ? frameAncestors(ws.allowedDomains) : "'none'"}`
  cspCache.set(workspaceId, { value, at: Date.now() })
  return value
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (pathname.startsWith("/widget/")) {
    const workspaceId = pathname.split("/")[2] ?? ""
    const res = NextResponse.next()
    if (/^[A-Za-z0-9_-]+$/.test(workspaceId)) {
      res.headers.set("Content-Security-Policy", await widgetCsp(workspaceId))
    }
    return res
  }

  if (pathname.startsWith("/dashboard") || pathname.startsWith("/onboarding")) {
    if (!getSessionCookie(request)) {
      const url = new URL("/auth/sign-in", request.url)
      url.searchParams.set("next", pathname + request.nextUrl.search)
      return NextResponse.redirect(url)
    }
  }
  return NextResponse.next()
}

export const config = {
  matcher: ["/dashboard/:path*", "/onboarding", "/widget/:path*"],
}
