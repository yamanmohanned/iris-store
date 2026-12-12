#!/bin/sh
# Nightly backup loop (runs in the `backup` service, postgres image). Writes to /backups:
#   iris-db-YYYYmmdd-HHMMSS.dump            pg_dump custom format (restore with infrastructure/scripts/restore.sh)
#   iris-uploads-YYYYmmdd-HHMMSS.tar.gz     owner-uploaded pictures, videos and fonts
# Old files are removed after BACKUP_KEEP_DAYS. Copy /backups off the server too (docs/DEPLOYMENT-GUIDE.md §9).
set -eu

HOUR="${BACKUP_HOUR:-3}"
KEEP="${BACKUP_KEEP_DAYS:-14}"
export PGHOST="${PGHOST:-postgres}" PGUSER="${PGUSER:-iris}" PGDATABASE="${PGDATABASE:-iris}"

backup_once() {
  stamp="$(date +%Y%m%d-%H%M%S)"
  tmp="/backups/.iris-db-$stamp.dump.partial"
  pg_dump --format=custom --no-owner --file "$tmp"
  mv "$tmp" "/backups/iris-db-$stamp.dump"
  tar -czf "/backups/.iris-uploads-$stamp.tar.gz.partial" -C /data/uploads .
  mv "/backups/.iris-uploads-$stamp.tar.gz.partial" "/backups/iris-uploads-$stamp.tar.gz"
  find /backups -maxdepth 1 -type f \( -name 'iris-db-*.dump' -o -name 'iris-uploads-*.tar.gz' \) -mtime "+$KEEP" -delete
  echo "backup $stamp done: $(du -h "/backups/iris-db-$stamp.dump" | cut -f1) database, $(du -h "/backups/iris-uploads-$stamp.tar.gz" | cut -f1) uploads"
}

# first backup shortly after start (proves the credentials work), then every day at BACKUP_HOUR
sleep 60
backup_once || echo "backup FAILED" >&2
while true; do
  now="$(date +%s)"
  next="$(date -d "$(date +%Y-%m-%d) $(printf '%02d' "$HOUR"):00:00" +%s)"
  [ "$next" -le "$now" ] && next=$((next + 86400))
  sleep $((next - now))
  backup_once || echo "backup FAILED" >&2
done
