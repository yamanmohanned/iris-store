#!/bin/sh
# Nightly backup loop (runs in the `backup` service, postgres image). Writes to /backups:
#   iris-db-YYYYmmdd-HHMMSS.dump            pg_dump custom format (restore with infrastructure/scripts/restore.sh)
#   iris-uploads-YYYYmmdd-HHMMSS.tar.gz     owner-uploaded pictures, videos and fonts
#
# A file counts as a backup only after it was written completely and read back successfully (pg_restore reads the whole
# dump, tar -t lists the archive). A failed run says "backup FAILED", keeps no half-written file and leaves the earlier
# backups alone: old files are removed after BACKUP_KEEP_DAYS, and only once a newer file of the same kind was made.
#
#   sh backup.sh          run forever: one backup a minute after the start, then one every day at BACKUP_HOUR
#   sh backup.sh --once   one backup now (docker compose run --rm backup --once); exits non-zero when it failed
#
# Copy /backups off the server too, and check it with infrastructure/scripts/verify-backup.sh (docs/DEPLOYMENT-GUIDE.md §9).
#
# `set -e` is left out on purpose: the shell switches it off inside a function that is called after `||` (which is how the
# loop below calls backup_once), so a failing command would be ignored. Every step is checked explicitly instead.
set -u

DIR="${BACKUP_DIR:-/backups}"
UPLOADS="${UPLOADS_DIR:-/data/uploads}"
KEEP="${BACKUP_KEEP_DAYS:-14}"
HOUR="${BACKUP_HOUR:-3}"
case "$KEEP" in '' | *[!0-9]*) KEEP=14 ;; esac
case "$HOUR" in '' | *[!0-9]*) HOUR=3 ;; esac
# a leading zero ("08") would be read as octal by printf
HOUR="$(expr "$HOUR" + 0)"
[ "$HOUR" -le 23 ] || HOUR=3
export PGHOST="${PGHOST:-postgres}" PGUSER="${PGUSER:-iris}" PGDATABASE="${PGDATABASE:-iris}"

prune() {
  find "$DIR" -maxdepth 1 -type f -name "$1" -mtime "+$KEEP" -delete
}

backup_once() {
  stamp="$(date +%Y%m%d-%H%M%S)"
  db="$DIR/iris-db-$stamp.dump"
  up="$DIR/iris-uploads-$stamp.tar.gz"
  db_part="$DIR/.iris-db-$stamp.dump.partial"
  up_part="$DIR/.iris-uploads-$stamp.tar.gz.partial"
  failed=0
  # leftovers of a run that was killed; an hour old at least, so that a backup running at the same moment is left alone
  find "$DIR" -maxdepth 1 -type f -name '.iris-*.partial' -mmin +60 -delete

  if pg_dump --format=custom --no-owner --file "$db_part" && pg_restore --file=/dev/null "$db_part" && mv "$db_part" "$db"; then
    prune 'iris-db-*.dump'
  else
    echo "backup FAILED: the database dump did not complete or cannot be read back" >&2
    rm -f "$db_part"
    failed=1
  fi

  tar -czf "$up_part" -C "$UPLOADS" .
  rc=$?
  # tar exits with 1 when a file changed while it was read (an upload arrived): the archive itself is complete
  if [ "$rc" -le 1 ] && tar -tzf "$up_part" >/dev/null 2>&1 && mv "$up_part" "$up"; then
    prune 'iris-uploads-*.tar.gz'
  else
    echo "backup FAILED: the uploads archive did not complete or cannot be read back" >&2
    rm -f "$up_part"
    failed=1
  fi

  if [ "$failed" -ne 0 ]; then
    return 1
  fi
  echo "backup $stamp done: $(du -h "$db" | cut -f1) database, $(du -h "$up" | cut -f1) uploads"
}

if [ "${1:-}" = "--once" ]; then
  backup_once
  exit $?
fi

# first backup shortly after start (proves the credentials work), then every day at BACKUP_HOUR
sleep 60
backup_once || echo "the next backup attempt is at ${HOUR}:00" >&2
while true; do
  now="$(date +%s)"
  next="$(date -d "$(date +%Y-%m-%d) $(printf '%02d' "$HOUR"):00:00" +%s)"
  [ "$next" -le "$now" ] && next=$((next + 86400))
  sleep $((next - now))
  backup_once || echo "the next backup attempt is tomorrow at ${HOUR}:00" >&2
done
