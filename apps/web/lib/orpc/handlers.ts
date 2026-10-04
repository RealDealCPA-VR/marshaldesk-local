import "server-only"
import { OpenAPIHandler } from "@orpc/openapi/fetch"
import { onError } from "@orpc/server"
import { RPCHandler } from "@orpc/server/fetch"
import { router } from "./router"

function logError(error: unknown) {
  const e = error as { status?: number }
  if (e.status && e.status < 500) return
  console.error("[orpc]", error)
}

export const rpcHandler = new RPCHandler(router, { interceptors: [onError(logError)] })
export const openApiHandler = new OpenAPIHandler(router, { interceptors: [onError(logError)] })

/** The origin the browser used, as seen through Caddy or a tunnel. */
export function requestOrigin(request: Request) {
  const h = request.headers
  const host = h.get("x-forwarded-host") ?? h.get("host")
  const proto = h.get("x-forwarded-proto") ?? new URL(request.url).protocol.replace(":", "")
  return host ? `${proto}://${host}` : new URL(request.url).origin
}
