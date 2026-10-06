#!/usr/bin/env node
// Writes tests/e2e/.env so the test suites can reach the Docker stack from this machine.
//   node scripts/e2e-env.mjs && pnpm --filter @marshaldesk/e2e smoke && pnpm --filter @marshaldesk/e2e ui
import { readFileSync, writeFileSync } from "node:fs"

const env = Object.fromEntries(
  readFileSync(".env", "utf8")
    .split(/\r?\n/)
    .map((l) => /^([A-Z0-9_]+)=(.*)$/.exec(l))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
)
const port = (k, d) => env[k] || d
const out = {
  BASE_URL: env.PUBLIC_URL || `http://localhost:${port("APP_PORT", 8080)}`,
  DEMO_URL: `http://localhost:${port("DEMO_SITE_PORT", 8090)}`,
  DEMO_ORIGIN: `http://localhost:${port("DEMO_SITE_PORT", 8090)}`,
  MAILPIT_URL: `http://localhost:${port("MAILPIT_PORT", 8025)}`,
  JOBS_URL: `http://localhost:${port("JOBS_PORT", 4100)}`,
  JOBS_SECRET: env.JOBS_SECRET,
  REALTIME_URL: `http://localhost:${port("REALTIME_PORT", 1999)}`,
  DATABASE_URL: `postgresql://${env.POSTGRES_USER || "marshaldesk"}:${env.POSTGRES_PASSWORD}@localhost:${port("POSTGRES_PORT", 5432)}/${env.POSTGRES_DB || "marshaldesk"}`,
  STORAGE_ENDPOINT: `http://localhost:${port("MINIO_PORT", 9000)}`,
  STORAGE_ACCESS_KEY: env.STORAGE_ACCESS_KEY || "marshaldesk",
  STORAGE_SECRET_KEY: env.STORAGE_SECRET_KEY,
}
writeFileSync(
  "tests/e2e/.env",
  Object.entries(out)
    .map(([k, v]) => `${k}=${v}`)
    .join("\n") + "\n",
)
console.log(`Wrote tests/e2e/.env for ${out.BASE_URL}`)
