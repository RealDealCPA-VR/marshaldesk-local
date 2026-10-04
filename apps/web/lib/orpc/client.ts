"use client"

import type { Contract } from "@marshaldesk/shared/contract"
import { createORPCClient } from "@orpc/client"
import { RPCLink } from "@orpc/client/fetch"
import type { ContractRouterClient } from "@orpc/contract"
import { createTanstackQueryUtils } from "@orpc/tanstack-query"

export type Client = ContractRouterClient<Contract>

function rpcUrl() {
  return typeof window === "undefined" ? "http://localhost/rpc" : `${window.location.origin}/rpc`
}

/** Dashboard client: authenticated by the Better Auth session cookie. */
export const client: Client = createORPCClient(new RPCLink({ url: rpcUrl }))
export const orpc = createTanstackQueryUtils(client)

/** Widget client: authenticated by the visitor token. */
export function createWidgetClient(getToken: () => string | null): Client {
  return createORPCClient(
    new RPCLink({
      url: rpcUrl,
      headers: (): Record<string, string> => {
        const token = getToken()
        return token ? { authorization: `Bearer ${token}` } : {}
      },
    }),
  )
}
