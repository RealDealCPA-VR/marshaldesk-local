# Tech stack (locked)

Linked from the [PRD](PRD.md). A new agent should be able to implement a feature without choosing a library. Every rejection has a one-sentence reason.

## Runtime

| Piece | Choice | Version | Why |
|---|---|---|---|
| Node | Node 24 in containers (22+ on the host) | | LTS |
| Package manager | pnpm workspaces, no Turborepo | 10.12 | Four deployables do not need an orchestrator |
| App | Next.js App Router, no `src/`, TypeScript strict, `output: "standalone"` | 16.3 | One app for dashboard, widget and API; agents write it reliably |
| API | oRPC, contract-first in `packages/shared`, RPC handler at `/rpc` and OpenAPI handler at `/api/v1` | 1.15 (stable) | One contract, two doors |
| Data fetching | TanStack Query via `@orpc/tanstack-query`; realtime events write into the cache | 5.x | |
| Database access | Prisma with `@prisma/adapter-pg`, in `packages/db` | 7.10 | Readable; the two vector operations are raw SQL in `packages/db/src/vector.ts` |
| Database | Postgres + pgvector (`pgvector/pgvector:pg18`) | 18 | One database, no separate vector store |
| Auth | Better Auth (self-hosted): email + password, `emailOTP`, `magicLink`, optional Google | 1.7 | The local equivalent of Neon Auth (managed Better Auth) |
| Realtime | Node `ws` server with PartyServer-style rooms (`/parties/{conversation,workspace}/{id}`) | ws 8 | Durable Objects need Cloudflare; this keeps the same contract locally |
| Background work | `jobs` Node service, triggered by MinIO bucket notifications and a 15-minute timer | | The local equivalent of the Neon Function `jobs` |
| Storage | MinIO (S3 API), presigned PUTs, `uploads` private and `profile-images` public-read | | A 50 MB file must not pass through the app server |
| Edge | Caddy: one origin for app, websockets and storage | 2 | Presigned URLs, cookies and websockets all share the public origin |
| Email | Resend HTTP API when `RESEND_API_KEY` is set; otherwise Nodemailer → SMTP (Mailpit locally). `packages/shared/src/mail.ts` | | One function for both; Resend calls carry idempotency keys |
| UI | Tailwind 4, shadcn `base-nova` (Base UI), lucide icons, Geist Sans / Mono / Pixel from the `geist` package | | Fonts are bundled, so there is no font CDN |
| Forms | React Hook Form + Zod 4 (the same schemas as the API) | | |
| Markdown in chat | Streamdown | 2.7 | Renders partial streams |
| PDF parsing | `unpdf` | 1.8 | |
| Widget embed | `apps/web/embed/embed.ts` bundled by esbuild to `public/embed.js` (gitignored; built by dev and build) | | |
| User agent | `ua-parser-js` | 2 | |
| Avatars | DiceBear generated locally: `glass` for owners, `thumbs` for visitors | 9 | No avatar API calls |
| Lint / format | ESLint (`eslint-config-next`, React Compiler rules) + Prettier | | Not Biome |
| Tests | No unit test framework. `pnpm typecheck`, `pnpm lint`, the chunker test, and the two e2e suites (`tests/e2e`, Playwright for the browser one) | | The checklist is the bar |

## Product models

All model calls go through `packages/shared/src/ai.ts`, which routes each call by its model setting (`provider:model`, see `ai/providers.ts`):

- **OpenAI-compatible** (default; also OpenAI and Gemini, which expose OpenAI-compatible APIs): a small fetch client for `/chat/completions` (JSON schema output, streaming, tools) and `/embeddings`. OpenAI requests use `max_completion_tokens` and `reasoning_effort` for reasoning models.
- **Anthropic**: the official `@anthropic-ai/sdk` on the beta Messages API (`ai/anthropic.ts`): `output_config.format` for JSON, streaming with a `cannot_answer` tool (`eager_input_streaming`), `effort`, cached system prompt, `stop_reason: "refusal"` handled as a handoff, and `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`) on models that support it.

We use our own small client for the OpenAI-compatible path instead of the Vercel AI SDK because those gateways are plain OpenAI-compatible and the client is short enough to read; the Anthropic path uses Anthropic's SDK.

| Job | Default model | Notes |
|---|---|---|
| Classify, off-topic refusals, small talk | `fleet-fast` (GLM-5.3-Flash on the tailnet LiteLLM) | JSON schema output, temperature 0 |
| Answers | `fleet-fast` | Streamed, `cannot_answer` tool plus a sentinel fallback for models that ignore tools |
| Suggested questions | `fleet` | |
| Embeddings | `qwen3-embedding:0.6b` on the bundled Ollama | 1024 dimensions, cosine; queries get the Qwen3 instruction prefix |

Measured on the tailnet gateway: classify about 1.2 s, first answer token about 1.2 s, retrieval about 30 to 70 ms.

## Retrieval rules

Top 5 · best ≥ 0.5 or handoff `no_relevant_knowledge` · others ≥ 0.4 join · last 10 messages · follow-ups ≤ 6 words embedded alone and with the previous visitor question (the better match wins) · filter by `workspaceId` and the ready revision before ranking · hold the stream until 40 characters.

Chunking: custom splitter (`packages/shared/src/chunker.ts`). Headings, then paragraphs, then sentences. About 800 tokens (characters ÷ 3.5) with about 100 tokens of overlap. Each chunk starts with its heading path.

## Explicitly not used

| Not used | Why |
|---|---|
| Server actions | Not the API layer; everything goes through the contract |
| Client-side database access, row-level security | The browser never queries the database |
| Drizzle | Prisma is the reviewable choice |
| LangChain | A 120-line splitter is easier to review than a framework |
| Third-party chat SaaS, hosted websockets | Data stays local |
| Biome, Turborepo | Taste, and no need |
| `next-themes` | It renders a script inside a client component (a React 19 warning); `lib/theme.tsx` uses `useSyncExternalStore` and a `<head>` script instead |
| Prisma 8 RC, oRPC 2 beta | Pre-release at build time. The course pins them for typed pgvector and v2 features; the stable lines plus raw SQL cover V1. Revisit when they ship stable. |
| MinIO image from Docker Hub | No longer published there; we use `cgr.dev/chainguard/minio` (override with `MINIO_IMAGE`) |

## Repo layout

```
apps/web/          Next.js: dashboard, widget, oRPC, auth, agent orchestration
apps/realtime/     websocket rooms
apps/jobs/         ingest, suggested questions, auto-close, storage bootstrap
packages/db/       Prisma schema, migrations, vector SQL
packages/shared/   contract, Zod, realtime events, tokens, AI client, chunker, prompts, storage
tests/e2e/         smoke and browser suites
docker/            Caddyfile, demo site
docs/              IDEA, PRD, TECH-STACK, DESIGN
```

## Docs to read for this stack

Next.js 16: `apps/web/node_modules/next/dist/docs/` (bundled) · Prisma 7: https://www.prisma.io/docs · oRPC: https://orpc.dev/docs · Better Auth: https://www.better-auth.com/docs · shadcn base-nova: https://ui.shadcn.com/docs · Base UI: https://base-ui.com · Streamdown: `node_modules/streamdown/README.md` · MinIO notifications: https://min.io/docs/minio/linux/administration/monitoring/publish-events-to-webhook.html
