#!/usr/bin/env bash
set -euo pipefail

# Database backup for Ascendia Ledger.
#
# Dumps the Postgres database named by DATABASE_URL to a timestamped,
# compressed, custom-format file (restorable with pg_restore) and prunes
# dumps older than the retention window.
#
# Usage:
#   DATABASE_URL="postgres://user:pass@host:port/db" ./scripts/backup-db.sh
#   # or, from the project, with the var already in your shell:
#   npm run db:backup
#
# Optional environment variables:
#   BACKUP_DIR    directory dumps are written to   (default: ./backups)
#   RETAIN_DAYS   delete dumps older than N days    (default: 14; 0 = keep all)
#
# IMPORTANT: run this OFF Railway — your own machine on a cron, a GitHub
# Action, or a separate host — so a Railway outage never takes the backups
# with it. Point DATABASE_URL at the PUBLIC connection string from the
# Railway Postgres plugin.
#
# The pg_dump client major version should be >= the server's. If you see a
# "server version mismatch" error, upgrade your local PostgreSQL client
# tools (e.g. `brew install postgresql@17`).

DATABASE_URL="${DATABASE_URL:-}"
if [ -z "$DATABASE_URL" ]; then
  echo "ERROR: DATABASE_URL is not set." >&2
  exit 1
fi

if ! command -v pg_dump >/dev/null 2>&1; then
  echo "ERROR: pg_dump not found. Install the PostgreSQL client tools." >&2
  exit 1
fi

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETAIN_DAYS="${RETAIN_DAYS:-14}"
mkdir -p "$BACKUP_DIR"

STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="$BACKUP_DIR/ascendia-$STAMP.dump"

echo "Backing up database -> $OUT"
pg_dump "$DATABASE_URL" \
  --format=custom \
  --no-owner \
  --no-privileges \
  --file="$OUT"

# A healthy custom-format dump is never tiny; guard against a silent failure
# that still exits 0 (e.g. an empty or truncated file).
SIZE="$(wc -c < "$OUT" | tr -d ' ')"
if [ "$SIZE" -lt 1000 ]; then
  echo "ERROR: dump is suspiciously small ($SIZE bytes) — treating as failure." >&2
  rm -f "$OUT"
  exit 1
fi

echo "Backup complete: $OUT ($SIZE bytes)"

if [ "$RETAIN_DAYS" -gt 0 ]; then
  echo "Pruning dumps older than $RETAIN_DAYS day(s):"
  find "$BACKUP_DIR" -name 'ascendia-*.dump' -type f -mtime +"$RETAIN_DAYS" -print -delete || true
fi

cat <<EOF

To restore this dump into an EMPTY target database:
  pg_restore --clean --if-exists --no-owner -d "\$TARGET_DATABASE_URL" "$OUT"

Test a restore periodically into a throwaway database — a backup you have
never restored is only a guess.
EOF
