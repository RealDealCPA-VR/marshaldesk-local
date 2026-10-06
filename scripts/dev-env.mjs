#!/usr/bin/env node
// Host development: run web, realtime and jobs with `pnpm dev`, infra in Docker.
// Writes apps/*/.env(.local) from the root .env with localhost endpoints.
//   docker compose up -d postgres minio mailpit embeddings embeddings-init
//   node scripts/dev-env.mjs && pnpm db:migrate && pnpm dev     -> http://localhost:3001
import { readFileSync, writeFileSync } from "node:fs"

const env = Object.fromEntries(
  readFileSync(".env", "utf8")
    .split(/\r?\n/)
    .map((l) => /^([A-Z0-9_]+)=(.*)$/.exec(l))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
)

const db = `postgresql://${env.POSTGRES_USER ?? "marshaldesk"}:${env.POSTGRES_PASSWORD}@localhost:${env.POSTGRES_PORT ?? 5432}/${env.POSTGRES_DB ?? "marshaldesk"}`
// Provider keys and email settings pass straight through when set.
const passthrough = Object.fromEntries(
  Object.entries(env).filter(
    ([k, v]) =>
      v !== "" &&
      /^(AI_PROVIDER|AI_EFFORT_|ANTHROPIC_|OPENAI_|GEMINI_|EMAIL_|RESEND_|SMTP_FROM)/.test(k),
  ),
)
const shared = {
  ...passthrough,
  APP_ENV: "development",
  PUBLIC_URL: "http://localhost:3001",
  DATABASE_URL: db,
  STORAGE_ENDPOINT: `http://localhost:${env.MINIO_PORT ?? 9000}`,
  STORAGE_PUBLIC_URL: `http://localhost:${env.MINIO_PORT ?? 9000}`,
  STORAGE_ACCESS_KEY: env.STORAGE_ACCESS_KEY ?? "marshaldesk",
  STORAGE_SECRET_KEY: env.STORAGE_SECRET_KEY,
  REALTIME_INTERNAL_URL: "http://localhost:1999",
  REALTIME_PUBLIC_URL: "ws://localhost:1999",
  REALTIME_PUBLISH_SECRET: env.REALTIME_PUBLISH_SECRET,
  REALTIME_TOKEN_SECRET: env.REALTIME_TOKEN_SECRET,
  JOBS_INTERNAL_URL: "http://localhost:4100",
  JOBS_SECRET: env.JOBS_SECRET,
  AI_BASE_URL: env.AI_BASE_URL,
  AI_API_KEY: env.AI_API_KEY ?? "",
  AI_MODEL_CLASSIFY: env.AI_MODEL_CLASSIFY,
  AI_MODEL_ANSWER: env.AI_MODEL_ANSWER,
  AI_MODEL_SUGGEST: env.AI_MODEL_SUGGEST,
  EMBEDDING_BASE_URL: `http://localhost:${env.EMBEDDINGS_PORT ?? 11434}/v1`,
  EMBEDDING_MODEL: env.EMBEDDING_MODEL,
  EMBEDDING_DIMENSIONS: env.EMBEDDING_DIMENSIONS,
}
const web = {
  ...shared,
  BETTER_AUTH_SECRET: env.BETTER_AUTH_SECRET,
  VISITOR_TOKEN_SECRET: env.VISITOR_TOKEN_SECRET,
  SMTP_HOST: "localhost",
  SMTP_PORT: env.SMTP_HOST_PORT ?? "1025",
  GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID ?? "",
  GOOGLE_CLIENT_SECRET: env.GOOGLE_CLIENT_SECRET ?? "",
  DEMO_SITE_URL: env.DEMO_SITE_URL ?? "http://localhost:8090",
}

const write = (path, obj) =>
  writeFileSync(
    path,
    Object.entries(obj)
      .map(([k, v]) => `${k}=${v ?? ""}`)
      .join("\n") + "\n",
  )

write("apps/web/.env.local", web)
write("apps/realtime/.env", shared)
write("apps/jobs/.env", { ...shared, STORAGE_TRIGGER_ARN: "arn:minio:sqs::JOBS:webhook" })
write("packages/db/.env", { DATABASE_URL: db })
console.log("Wrote apps/web/.env.local, apps/realtime/.env, apps/jobs/.env, packages/db/.env")
