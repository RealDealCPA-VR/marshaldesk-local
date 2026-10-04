import { openApiHandler, requestOrigin } from "@/lib/orpc/handlers"

// Same contract as /rpc, served as plain REST for scripts and integrations.
async function handle(request: Request) {
  const { response } = await openApiHandler.handle(request, {
    prefix: "/api/v1",
    context: { headers: request.headers, origin: requestOrigin(request) },
  })
  return response ?? new Response("Not found", { status: 404 })
}

export const GET = handle
export const POST = handle
export const PATCH = handle
export const DELETE = handle
