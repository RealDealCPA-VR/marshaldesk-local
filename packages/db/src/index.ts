import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "./generated/client"

export * from "./generated/client"
export * from "./vector"

declare global {
  var __marshaldeskPrisma: PrismaClient | undefined
}

function createClient() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error("DATABASE_URL is not set")
  const adapter = new PrismaPg({
    connectionString: url,
    max: Number(process.env.DB_POOL_MAX ?? 10),
  })
  return new PrismaClient({ adapter })
}

export function getDb(): PrismaClient {
  globalThis.__marshaldeskPrisma ??= createClient()
  return globalThis.__marshaldeskPrisma
}

/** Lazy proxy so importing this module never opens a connection at build time. */
export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getDb() as unknown as Record<string | symbol, unknown>
    const value = client[prop]
    return typeof value === "function" ? (value as Function).bind(client) : value
  },
})
