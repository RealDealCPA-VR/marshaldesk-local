#!/usr/bin/env bash
# Back up everything MarshalDesk stores: Postgres (accounts, workspaces, conversations,
# chunks and vectors) and object storage (uploaded sources, avatars).
#   ./scripts/backup.sh            -> backups/<timestamp>/{postgres.dump,storage.tgz}
set -euo pipefail
cd "$(dirname "$0")/.."
# Read single keys from .env (it is not shell syntax, e.g. SMTP_FROM has angle brackets).
envget() { { grep -E "^$1=" .env 2>/dev/null || true; } | tail -1 | cut -d= -f2- | tr -d $'\r'; }
POSTGRES_USER="$(envget POSTGRES_USER)"
POSTGRES_DB="$(envget POSTGRES_DB)"
PROJECT="${COMPOSE_PROJECT_NAME:-marshaldesk}"
# Git Bash on Windows: stop MSYS rewriting container paths, and give Docker a Windows host path.
export MSYS_NO_PATHCONV=1
HERE="$(pwd -W 2>/dev/null || pwd)"
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="backups/$STAMP"
mkdir -p "$OUT"

echo "Postgres -> $OUT/postgres.dump"
docker compose exec -T postgres pg_dump -U "${POSTGRES_USER:-marshaldesk}" -d "${POSTGRES_DB:-marshaldesk}" -Fc > "$OUT/postgres.dump"

echo "Object storage -> $OUT/storage.tgz"
docker run --rm -v "${PROJECT}_miniodata:/data:ro" -v "$HERE/$OUT:/backup" alpine \
  tar czf /backup/storage.tgz -C /data .

ls -lh "$OUT"
echo "Done: $OUT"
