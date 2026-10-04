# syntax=docker/dockerfile:1.7
# One Dockerfile, four runtime targets: web, realtime, jobs, migrate.

FROM node:24-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && corepack prepare pnpm@10.12.4 --activate
WORKDIR /repo

# ---- Dependencies (cached on lockfile) ----
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
COPY apps/web/package.json apps/web/
COPY apps/realtime/package.json apps/realtime/
COPY apps/jobs/package.json apps/jobs/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --ignore-scripts

# ---- Source + generated Prisma client ----
FROM deps AS source
COPY . .
RUN pnpm rebuild esbuild && pnpm --filter @marshaldesk/db db:generate

# ---- Next.js build (standalone) ----
FROM source AS web-build
# Placeholder so modules that read env at import time can load during the build. Never used to connect.
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build \
    BETTER_AUTH_SECRET=build-time-placeholder-secret-value
RUN pnpm --filter @marshaldesk/web build

FROM node:24-alpine AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3001 HOSTNAME=0.0.0.0
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
COPY --from=web-build --chown=app:app /repo/apps/web/.next/standalone ./
COPY --from=web-build --chown=app:app /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=web-build --chown=app:app /repo/apps/web/public ./apps/web/public
USER app
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD wget -qO- http://127.0.0.1:3001/api/health >/dev/null || exit 1
CMD ["node", "apps/web/server.js"]

# ---- Realtime and jobs run TypeScript directly with tsx ----
FROM source AS realtime
ENV NODE_ENV=production PORT=1999
EXPOSE 1999
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=5 \
  CMD wget -qO- http://127.0.0.1:1999/health >/dev/null || exit 1
CMD ["pnpm", "--filter", "@marshaldesk/realtime", "start"]

FROM source AS jobs
ENV NODE_ENV=production PORT=4100
EXPOSE 4100
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=5 \
  CMD wget -qO- http://127.0.0.1:4100/health >/dev/null || exit 1
CMD ["pnpm", "--filter", "@marshaldesk/jobs", "start"]

FROM source AS migrate
CMD ["pnpm", "--filter", "@marshaldesk/db", "db:migrate"]
