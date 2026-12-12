#!/bin/sh
# Update the running store to the checked-out code. Run on the server from the repository root:
#   git pull --ff-only && infrastructure/scripts/deploy.sh
# Builds the images, applies database migrations (the `migrate` service), restarts the services and waits for the health check.
# If the new version is not healthy the previous images are started again (images are tagged `previous` before the build).
set -eu
cd "$(dirname "$0")/../.."

compose="docker compose"
[ -f .env ] || { echo ".env is missing: copy .env.example and fill it in (docs/DEPLOYMENT-GUIDE.md §4)" >&2; exit 1; }

# a database backup first: a bad migration is the one thing the image rollback cannot undo
if $compose ps --status running postgres | grep -q postgres; then
  mkdir -p backups
  pre="backups/pre-deploy-$(date +%Y%m%d-%H%M%S).dump"
  $compose exec -T postgres pg_dump -U iris --format=custom iris > "$pre"
  echo "database backup: $pre"
fi

for svc in api web; do
  if docker image inspect "iris-$svc:latest" >/dev/null 2>&1; then docker tag "iris-$svc:latest" "iris-$svc:previous"; fi
done

$compose build --pull api web
$compose up -d --remove-orphans

echo "waiting for the store to become healthy..."
i=0
healthy() {
  for id in $($compose ps -q api web); do
    [ "$(docker inspect --format '{{.State.Health.Status}}' "$id")" = "healthy" ] || return 1
  done
  [ -n "$($compose ps -q api web)" ]
}
until healthy; do
  i=$((i + 1))
  if [ "$i" -gt 60 ]; then
    echo "NOT healthy after 5 minutes" >&2
    $compose logs --tail 60 migrate api web >&2 || true
    echo "rolling back to the previous images..." >&2
    "$(dirname "$0")/rollback.sh" || true
    exit 1
  fi
  sleep 5
done
$compose ps
echo "deployed."
