#!/bin/sh
# Update the running store to the checked-out code. Run on the server from the repository root:
#   git pull --ff-only && sh infrastructure/scripts/deploy.sh
# 1. dumps the database (and stops if the dump cannot be read back), 2. keeps the current images as `previous`,
# 3. builds, 4. applies migrations and restarts the services, 5. waits for the health checks.
# If the new version does not start or does not become healthy, the previous images are started again (rollback.sh).
# Database changes are never undone by a rollback: see docs/DEPLOYMENT-GUIDE.md §13.
set -eu
root="$(cd "$(dirname "$0")/../.." && pwd)"
scripts="$root/infrastructure/scripts"
cd "$root"

compose="docker compose"
# shellcheck source=common.sh
. "$scripts/common.sh"
[ -f .env ] || {
  echo ".env is missing: copy .env.example and fill it in (docs/DEPLOYMENT-GUIDE.md §4)" >&2
  exit 1
}

# a database backup first: a bad migration is the one thing the image rollback cannot undo
if $compose ps --status running postgres | grep -q postgres; then
  mkdir -p backups
  pre="backups/pre-deploy-$(date +%Y%m%d-%H%M%S).dump"
  if $compose exec -T postgres pg_dump -U iris --format=custom iris >"$pre.partial" &&
    $compose exec -T postgres pg_restore --list <"$pre.partial" >/dev/null; then
    mv "$pre.partial" "$pre"
    echo "database backup: $pre"
  else
    rm -f "$pre.partial"
    echo "the database backup before the update failed; nothing was changed" >&2
    exit 1
  fi
  # keep the ten newest pre-deploy dumps
  ls -1t backups/pre-deploy-*.dump 2>/dev/null | tail -n +11 | while read -r old; do rm -f "$old"; done
fi

for svc in api web; do
  if docker image inspect "iris-$svc:latest" >/dev/null 2>&1; then docker tag "iris-$svc:latest" "iris-$svc:previous"; fi
done

# a failed build changes nothing that is running
if ! $compose build --pull api web; then
  echo "the build failed; the running store was not touched" >&2
  exit 1
fi

# `up` itself fails when a service it waits for (migrate, api, web) does not come up, so that is a rollback case too
fail() {
  echo "$1" >&2
  $compose logs --tail 60 migrate api web >&2 || true
  if ! docker image inspect iris-api:previous iris-web:previous >/dev/null 2>&1; then
    echo "this was the first deployment, so there is no previous version to go back to; read the log above" >&2
    exit 1
  fi
  echo "rolling back to the previous images..." >&2
  if sh "$scripts/rollback.sh"; then
    echo "the previous version is running again; the new one was NOT deployed" >&2
  else
    echo "THE ROLLBACK FAILED TOO: see docs/DEPLOYMENT-GUIDE.md §13 and restore the backup if needed" >&2
  fi
  exit 1
}

$compose up -d --remove-orphans || fail "the new version did not start"

echo "waiting for the store to become healthy..."
wait_healthy "${HEALTH_WAIT_TRIES:-60}" || fail "NOT healthy after 5 minutes"
$compose ps
echo "deployed."
