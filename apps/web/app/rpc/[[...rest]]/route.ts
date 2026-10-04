import { requestOrigin, rpcHandler } from "@/lib/orpc/handlers"

async function handle(request: Request) {
  const { response } = await rpcHandler.handle(request, {
    prefix: "/rpc",
    context: { headers: request.headers, origin: requestOrigin(request) },
  })
  return response ?? new Response("Not found", { status: 404 })
}

export const GET = handle
export const POST = handle
