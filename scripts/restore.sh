#!/usr/bin/env bash
# Restore a backup made by backup.sh. This REPLACES the current database and storage.
#   ./scripts/restore.sh backups/<timestamp>
set -euo pipefail
cd "$(dirname "$0")/.."
DIR="${1:?usage: scripts/restore.sh backups/<timestamp>}"
# Read single keys from .env (it is not shell syntax, e.g. SMTP_FROM has angle brackets).
envget() { { grep -E "^$1=" .env 2>/dev/null || true; } | tail -1 | cut -d= -f2- | tr -d $'\r'; }
POSTGRES_USER="$(envget POSTGRES_USER)"
POSTGRES_DB="$(envget POSTGRES_DB)"
PROJECT="${COMPOSE_PROJECT_NAME:-marshaldesk}"
# Git Bash on Windows: stop MSYS rewriting container paths, and give Docker a Windows host path.
export MSYS_NO_PATHCONV=1
HERE="$(pwd -W 2>/dev/null || pwd)"

read -r -p "Replace the current database and storage with $DIR? [y/N] " ok
[[ "$ok" == "y" || "$ok" == "Y" ]] || exit 1

docker compose stop web jobs realtime minio
echo "Restoring Postgres"
docker compose exec -T postgres pg_restore -U "${POSTGRES_USER:-marshaldesk}" -d "${POSTGRES_DB:-marshaldesk}" --clean --if-exists --no-owner < "$DIR/postgres.dump"
echo "Restoring object storage"
docker run --rm -v "${PROJECT}_miniodata:/data" -v "$HERE/$DIR:/backup:ro" alpine \
  sh -c "rm -rf /data/* /data/.[!.]* 2>/dev/null; tar xzf /backup/storage.tgz -C /data"
docker compose up -d
echo "Restored from $DIR"
