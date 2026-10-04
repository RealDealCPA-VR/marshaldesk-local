import "server-only"
import { db } from "@marshaldesk/db"
import { headers } from "next/headers"
import { cache } from "react"
import { auth } from "./auth"

export const getSession = cache(async (reqHeaders?: Headers) => {
  return auth.api.getSession({ headers: reqHeaders ?? (await headers()) })
})

export const getMember = cache(async (userId: string) => {
  return db.member.findUnique({ where: { userId }, include: { workspace: true } })
})
