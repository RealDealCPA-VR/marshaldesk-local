#!/usr/bin/env node
// Creates .env from .env.example and fills empty secrets with random values.
// Safe to run again: existing values are never overwritten.
import { randomBytes } from "node:crypto"
import { existsSync, readFileSync, writeFileSync } from "node:fs"

const SECRETS = [
  "POSTGRES_PASSWORD",
  "STORAGE_SECRET_KEY",
  "BETTER_AUTH_SECRET",
  "VISITOR_TOKEN_SECRET",
  "REALTIME_TOKEN_SECRET",
  "REALTIME_PUBLISH_SECRET",
  "JOBS_SECRET",
]

const source = existsSync(".env")
  ? readFileSync(".env", "utf8")
  : readFileSync(".env.example", "utf8")
let filled = 0
const out = source
  .split(/\r?\n/)
  .map((line) => {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line)
    if (m && SECRETS.includes(m[1]) && m[2].trim() === "") {
      filled++
      return `${m[1]}=${randomBytes(24).toString("base64url")}`
    }
    return line
  })
  .join("\n")

writeFileSync(".env", out)
console.log(`.env ready (${filled} secret(s) generated).`)
