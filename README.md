# MarshalDesk Local

An Intercom-style support app that runs entirely on your own machine: a chat widget for any website, a dashboard inbox, and an AI agent that answers **only** from your documents and hands the conversation to you when they do not cover the question.

It is a fully local build of **MarshalDesk** from Jan Marshal's course *How Senior Engineers Build With AI* (see [`MarshalDesk-Senior-Engineer-Course.md`](MarshalDesk-Senior-Engineer-Course.md)). The product, flows, vocabulary, agent rules and checklist match the course. The cloud services are replaced by containers you own.

```
docker compose up -d --build      →  http://localhost:8080
```

---

## What it does

- **Widget.** One `<script>` tag on any website adds a chat bubble. It runs in an isolated iframe and loads only on domains you allow.
- **Live chat.** Messages, typing indicators and streamed agent answers appear on both sides without a refresh.
- **Knowledge base.** Upload PDF, Markdown or TXT, or paste text. Each source is parsed, chunked, embedded and stored in Postgres with pgvector.
- **An agent that knows its limits.** Each message is classified first. Support questions are answered from your sources. Small talk gets a short reply. Off-topic requests and prompt injection get a polite refusal. Anything the docs do not cover is **handed off** to you. The agent never guesses.
- **Inbox.** Conversations by state (`ai`, `waiting`, `human`, `closed`), visitor details (approximate location, local time, language, device, browser, current page; never the raw IP), reply, hand back to the agent, close, and **"How the agent handled this"** for every turn.
- **Notifications.** Sound, tab badge, and browser notifications once you allow them.
- **Background jobs.** Storage-triggered ingest, suggested questions, auto-close after 24 idle hours, and a sweep for stuck uploads.

## Architecture

```
                         ┌───────────────── one origin: http://localhost:8080 ─────────────────┐
 business site           │                                                                       │
 <script embed.js> ──────┤  Caddy ─┬─ /            → web       Next.js 16: dashboard, widget,    │
   └─ iframe /widget/:id │         │                           oRPC (/rpc, /api/v1), auth, agent │
                         │         ├─ /parties/*   → realtime  websocket rooms (PartyServer API) │
 owner's browser ────────┤         └─ /uploads/*   → minio     S3 storage, presigned PUTs        │
                         │            /profile-images/*                                          │
                         └───────────────────────────────────────────────────────────────────────┘
   web ──► postgres (pgvector)   web ──► realtime /publish   web ──► jobs   minio ──trigger──► jobs
   web, jobs ──► AI gateway (OpenAI-compatible; your tailnet LiteLLM)   ──► embeddings (Ollama)
   web ──► mailpit (SMTP: verification codes, magic links)
```

| Course (cloud) | MarshalDesk Local | Notes |
|---|---|---|
| Neon Postgres + pgvector | `postgres` (pgvector/pg18) | One database, many workspaces. Isolation in code. |
| Neon Auth (managed Better Auth) | Better Auth inside `web` | Email + password with a 6-digit code, magic link (existing accounts only), optional Google. |
| Neon Object Storage | `minio` | `uploads` (private), `profile-images` (public-read). Browser uploads straight to storage. |
| Neon Function `jobs` | `jobs` service | Storage trigger, `/ingest/text`, `/suggested-questions`, 15-minute schedule. |
| Neon AI Gateway | Any OpenAI-compatible gateway | Default: LiteLLM on the tailnet (`spark-049d`, `100.66.161.52:4000`). |
| Qwen3 embeddings via gateway | `embeddings` (Ollama, `qwen3-embedding:0.6b`) | 1024 dimensions, cosine, same as the course. |
| PartyServer on Cloudflare | `realtime` service | Same rooms, 60-second tokens checked before the upgrade, clients may only send typing. |
| Vercel | `web` container behind `caddy` | Standalone Next.js build. |
| Vercel `geolocation()` | Proxy geo headers, else the browser's time zone | Raw IPs are never stored. |
| Neon's shared email sender | `mailpit` | Catches every email at http://localhost:8025. Point `SMTP_*` at a real sender for production. |

## Quick start

Requirements: Docker Desktop (or Docker Engine with Compose v2), and Node 22+ for the setup script. A GPU is optional.

```sh
node scripts/setup.mjs            # creates .env with random secrets
docker compose up -d --build      # first build takes a few minutes; the embedding model downloads once
```

Then:

1. Open **http://localhost:8080** and select **Get started**.
2. Sign up. The verification code arrives in **Mailpit at http://localhost:8025**.
3. Name your business. You land in the dashboard.
4. **Home → Knowledge base**: upload a document. `scripts/fixtures/northwind-help.md` is a good demo. Watch it turn **Ready**.
5. **Home → Install → Open demo site**: a sample business site on a different origin (http://localhost:8090) with your widget on it. Ask it something.
6. **Inbox**: watch the conversation arrive live, open "How the agent handled this", reply, and hand back.

Use the GPU for embeddings: `docker compose -f docker-compose.yml -f docker-compose.gpu.yml up -d`.

## The AI models

Chat models come from any **OpenAI-compatible** endpoint. The defaults point at the LiteLLM gateway on the tailnet:

| Job | Env var | Default |
|---|---|---|
| Classify, off-topic refusals, small talk | `AI_MODEL_CLASSIFY` | `fleet-fast` |
| Answers, streamed, with a `cannot_answer` tool | `AI_MODEL_ANSWER` | `fleet-fast` |
| Suggested questions | `AI_MODEL_SUGGEST` | `fleet` |
| Embeddings (separate endpoint) | `EMBEDDING_MODEL` | `qwen3-embedding:0.6b` on the bundled Ollama |

The gateway must support `response_format: json_schema`, streaming, and tool calls. The tailnet gateway (GLM via vLLM) was tested for all three. To use a different gateway, set `AI_BASE_URL` and `AI_API_KEY`. That can be another machine on your tailnet, LM Studio, vLLM, Ollama or a hosted provider. If the gateway is unreachable, the agent hands every question to a person instead of guessing.

The embedding size is fixed at **1024** by the database schema. If you switch to a model with a different size, change the `vector(1024)` column and re-ingest.

## Connecting a real business site

The widget is one line of HTML (copy it from **Home → Install**):

```html
<script src="https://YOUR-PUBLIC-URL/embed.js" data-workspace="WORKSPACE_ID" async></script>
```

For a site on the internet to load it, people's browsers must be able to reach your MarshalDesk. Everything a browser touches is on **one origin** (Caddy on port 8080), so you expose a single port:

1. **Choose the public URL** and set it in `.env`:
   ```ini
   APP_ENV=production                    # localhost no longer loads the widget
   PUBLIC_URL=https://desk.example.com   # exactly what browsers will use
   ```
2. **Expose port 8080** with one of these:
   - **Tailscale Funnel** (you already use Tailscale): `tailscale funnel --bg 8080`, then `PUBLIC_URL=https://<this-machine>.<tailnet>.ts.net`.
   - **Cloudflare Tunnel**: create a tunnel in the Cloudflare dashboard with a public hostname pointing to `http://caddy:80`, put its token in `CLOUDFLARE_TUNNEL_TOKEN`, then `docker compose --profile tunnel up -d`.
   - **Your own reverse proxy or port forward** with TLS in front of port 8080.
3. **Restart**: `docker compose up -d`.
4. In the dashboard, add the site's domain under **Home → Widget → Allowed domains** (for example `shop.example.com`, or `*.example.com`).
5. Paste the snippet on the site. **Home → Install** shows when the widget was first seen on an allowed domain.

Only on the tailnet: keep `APP_ENV=development` or use `production` with `PUBLIC_URL=http://<tailnet-ip>:8080`. This exact setup is covered by the production smoke test (`EXPECT_PRODUCTION=1`).

What protects the widget on the open internet:
- `frame-ancestors` CSP built from your allowed domains, so browsers refuse to render the widget elsewhere.
- The boot API refuses origins that are not allowed. In production, localhost is never implied.
- Visitor tokens are signed per workspace. Realtime tokens last 60 seconds and cover one room.
- Every workspace query is scoped by the `workspaceId` from the session or visitor token, never from the request body.

## Where the data lives

All state is in four named Docker volumes. Containers can be rebuilt or removed without losing it.

| Volume | Holds |
|---|---|
| `marshaldesk_pgdata` | Postgres: accounts, sessions, workspaces, visitors, conversations, messages, agent turns, sources, chunks and their vectors |
| `marshaldesk_miniodata` | Uploaded knowledge files (`uploads/workspaces/<id>/sources/...`) and agent avatars (`profile-images/...`) |
| `marshaldesk_ollama` | The downloaded embedding model (re-downloadable) |
| `marshaldesk_maildata` | Mailpit's captured emails (development only) |

```sh
./scripts/backup.sh                         # backups/<timestamp>/{postgres.dump, storage.tgz}
./scripts/restore.sh backups/<timestamp>    # replaces current data (asks first)
```

`docker compose down` keeps the data. `docker compose down -v` **deletes all of it**.

The secrets in `.env` sign sessions and tokens. Keep `.env` with your backups. If you lose `BETTER_AUTH_SECRET`, everyone has to sign in again. If you lose `STORAGE_SECRET_KEY` or `POSTGRES_PASSWORD`, you lose access to the existing volumes.

## Ports

| Port | Service | Bound to |
|---|---|---|
| 8080 | The app (Caddy): dashboard, widget, API, websockets, storage | `APP_BIND` (default `0.0.0.0`) |
| 8090 | Demo business site | 127.0.0.1 |
| 8025 | Mailpit inbox | 127.0.0.1 |
| 5432, 9000/9001, 11434, 1999, 4100 | Postgres, MinIO (API/console), Ollama, realtime, jobs | 127.0.0.1 only |

Change any of them in `.env` (`APP_PORT`, `DEMO_SITE_PORT`, `MAILPIT_PORT`, ...).

## Development

Run the infrastructure in Docker and the three apps on the host with hot reload:

```sh
pnpm install
docker compose up -d postgres minio mailpit embeddings embeddings-init demo-site
# MinIO must call the jobs service on the host for the storage trigger:
echo "STORAGE_TRIGGER_ENDPOINT=http://host.docker.internal:4100/storage-trigger" >> .env && docker compose up -d minio
node scripts/dev-env.mjs          # writes apps/*/.env from .env with localhost endpoints
pnpm db:migrate
pnpm dev                          # web on http://localhost:3001, realtime :1999, jobs :4100
```

Remove the `STORAGE_TRIGGER_ENDPOINT` line again before going back to the full Docker stack.

| Command | Does |
|---|---|
| `pnpm typecheck` | TypeScript, every package |
| `pnpm lint` | ESLint (web) and type-level lint (services) |
| `pnpm build` | Production builds |
| `pnpm --filter @marshaldesk/shared test:chunker` | Chunker unit test |
| `pnpm format` | Prettier |

Add a dependency to the package that uses it: `pnpm --filter @marshaldesk/web add <pkg>`. shadcn components (style `base-nova`, Base UI primitives, use `render` props, not `asChild`): `cd apps/web && pnpm dlx shadcn@latest add <name>`.

## Testing

Two end-to-end suites run against a live stack:

```sh
node scripts/e2e-env.mjs                          # points the tests at the Docker stack
pnpm --filter @marshaldesk/e2e smoke              # 39 checks: auth, ingest, the full agent checklist,
                                                  # handoff, realtime, tenant isolation, jobs
pnpm --filter @marshaldesk/e2e exec playwright install chromium
pnpm --filter @marshaldesk/e2e ui                 # headless browser walk-through with screenshots
```

The smoke suite runs all 13 cases of the agent checklist in [`docs/PRD.md`](docs/PRD.md#9-agent-behavior-spec-and-manual-checklist), against real models. Production mode: set `APP_ENV=production` and a non-localhost `PUBLIC_URL`, then run with `EXPECT_PRODUCTION=1 DEMO_ORIGIN=https://shop.example.com`.

## Repository layout

```
apps/web/          Next.js 16: landing, auth, dashboard, widget, oRPC, agent orchestration, embed.js
apps/realtime/     Websocket rooms (local PartyServer equivalent)
apps/jobs/         Ingest, suggested questions, auto-close, storage bootstrap (local Neon Function equivalent)
packages/db/       Prisma 7 schema, migrations, the two raw-SQL vector operations
packages/shared/   oRPC contract, Zod schemas, realtime events, tokens, AI client, chunker, prompts, storage
tests/e2e/         Smoke suite and browser walk-through
docker/            Caddyfile, demo business site
docs/              IDEA, PRD, TECH-STACK, DESIGN
CONTEXT.md         The words
AGENTS.md          Rules for coding agents
```

## Troubleshooting

- **`localhost:8080` gives an empty reply.** Another program is on that port. Set `APP_PORT` (and `PUBLIC_URL`) in `.env`.
- **Sources stay "Processing".** Check `docker compose logs jobs`. Usually the embedding model is still downloading (`docker compose logs embeddings-init`) or the AI gateway is unreachable.
- **Every question is handed off with "Agent error".** The chat gateway is unreachable. Check `AI_BASE_URL` from inside Docker: `docker compose exec web sh -c 'wget -qO- $AI_BASE_URL/models'`.
- **The widget does not appear on my site.** Its domain is not in Allowed domains, `PUBLIC_URL` does not match the URL in the snippet, or the site is HTTPS and MarshalDesk is HTTP (mixed content).
- **Sign-in fails from another machine.** `PUBLIC_URL` must be the URL that machine uses. Add extra origins to `AUTH_TRUSTED_ORIGINS`.
