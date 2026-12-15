#!/bin/sh
# Restore a backup made by the `backup` service.
#   sh infrastructure/scripts/restore.sh backups/iris-db-20261211-030000.dump [backups/iris-uploads-20261211-030000.tar.gz]
# Stops the API and web, replaces the database (and the uploads when a second file is given), starts everything again.
# Run it from the repository root on the server. It asks before it changes anything, checks that the backup can be read
# first, and keeps a safety copy of what is there now; without that copy it does not go on.
set -eu
cd "$(dirname "$0")/../.."

db="${1:?usage: restore.sh <database .dump> [uploads .tar.gz]}"
uploads="${2:-}"
[ -f "$db" ] || { echo "not found: $db" >&2; exit 1; }
[ -z "$uploads" ] || [ -f "$uploads" ] || { echo "not found: $uploads" >&2; exit 1; }

compose="docker compose"
$compose up -d --wait postgres
# a backup that cannot be read must never reach the point where the live database is replaced
$compose exec -T postgres pg_restore --list <"$db" >/dev/null || { echo "cannot read $db: it is not a valid database backup; nothing was changed" >&2; exit 1; }
[ -z "$uploads" ] || tar -tzf "$uploads" >/dev/null || { echo "cannot read $uploads: it is not a valid uploads archive; nothing was changed" >&2; exit 1; }

printf 'This REPLACES the live database with %s%s. Type RESTORE to continue: ' "$db" "${uploads:+ and the uploads with $uploads}"
read -r answer
[ "$answer" = "RESTORE" ] || { echo "cancelled"; exit 1; }

$compose stop web api caddy
# keep a safety copy of what is there now; no copy, no restore
safety="backups/before-restore-$(date +%Y%m%d-%H%M%S).dump"
if $compose exec -T postgres pg_dump -U iris --format=custom iris >"$safety.partial" && $compose exec -T postgres pg_restore --list <"$safety.partial" >/dev/null; then
  mv "$safety.partial" "$safety"
  echo "safety copy: $safety"
else
  rm -f "$safety.partial"
  echo "the safety copy of the current database failed; nothing was replaced. Starting the store again." >&2
  $compose up -d
  exit 1
fi

$compose exec -T postgres psql -U iris -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS iris_restore" -c "CREATE DATABASE iris_restore"
$compose exec -T postgres pg_restore -U iris -d iris_restore --no-owner --exit-on-error <"$db"
$compose exec -T postgres psql -U iris -d postgres -v ON_ERROR_STOP=1 \
  -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'iris'" \
  -c "DROP DATABASE iris" -c "ALTER DATABASE iris_restore RENAME TO iris"

if [ -n "$uploads" ]; then
  $compose run --rm --no-deps -T --entrypoint sh api -c 'find /data/uploads -mindepth 1 -delete && tar -xzf - -C /data/uploads' <"$uploads"
fi

# migrations run again on start (a no-op when the backup is current, an upgrade when it is older)
$compose up -d
echo "restored. Check https://your-domain/api/v1/health/ready"
