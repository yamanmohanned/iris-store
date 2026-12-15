#!/bin/sh
# Check that the newest backups exist, are recent and can be read back. Run it on the server:
#   sh infrastructure/scripts/verify-backup.sh [maximum age in hours, default 26]
# Exit status 0: the newest database dump and uploads archive are fresh and readable. 1: something is wrong (it says what).
# Safe to run from cron, for example every morning: 30 8 * * *  cd ~/iris && sh infrastructure/scripts/verify-backup.sh
set -eu
cd "$(dirname "$0")/../.."

max_hours="${1:-26}"
case "$max_hours" in '' | *[!0-9]*) echo "usage: verify-backup.sh [maximum age in hours]" >&2; exit 2 ;; esac
max_minutes=$((max_hours * 60))
problems=0

report() {
  echo "PROBLEM: $1" >&2
  problems=$((problems + 1))
}

fresh() {
  [ -n "$(find "$1" -mmin "-$max_minutes" 2>/dev/null)" ]
}

db="$(ls -1t backups/iris-db-*.dump 2>/dev/null | head -n 1 || true)"
if [ -z "$db" ]; then
  report "no database backup in ./backups (check: docker compose logs backup)"
elif ! fresh "$db"; then
  report "the newest database backup ($db) is older than $max_hours hours (check: docker compose logs backup)"
elif ! docker compose exec -T postgres pg_restore --list <"$db" >/dev/null 2>&1; then
  report "$db cannot be read back (is the postgres container running? otherwise the file is damaged)"
else
  echo "OK  $db  ($(du -h "$db" | cut -f1))"
fi

up="$(ls -1t backups/iris-uploads-*.tar.gz 2>/dev/null | head -n 1 || true)"
if [ -z "$up" ]; then
  report "no uploads backup in ./backups"
elif ! fresh "$up"; then
  report "the newest uploads backup ($up) is older than $max_hours hours"
elif ! tar -tzf "$up" >/dev/null 2>&1; then
  report "$up cannot be read back: the archive is damaged"
else
  echo "OK  $up  ($(du -h "$up" | cut -f1))"
fi

[ "$problems" -eq 0 ]
