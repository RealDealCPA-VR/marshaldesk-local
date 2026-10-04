import { auth } from "@/lib/auth"
import { toNextJsHandler } from "better-auth/next-js"

// The one route that bypasses oRPC: Better Auth's own handler.
export const { GET, POST } = toNextJsHandler(auth)
