#!/bin/sh
# Go back to the images that ran before the last deploy (tagged iris-api:previous / iris-web:previous by deploy.sh).
#   sh infrastructure/scripts/rollback.sh
# Database changes are NOT undone: if the last release changed the schema, restore a backup with restore.sh instead.
# The migrate service is not run (--no-deps): it would start the new image's migrations again, which is what may have failed.
set -eu
root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root"

compose="docker compose"
# shellcheck source=common.sh
. "$root/infrastructure/scripts/common.sh"

for svc in api web; do
  docker image inspect "iris-$svc:previous" >/dev/null 2>&1 || {
    echo "no previous image for $svc" >&2
    exit 1
  }
done

IRIS_API_IMAGE=iris-api:previous IRIS_WEB_IMAGE=iris-web:previous $compose up -d --no-build --no-deps api web

if ! wait_healthy "${HEALTH_WAIT_TRIES:-36}"; then
  echo "the previous images did not become healthy within 3 minutes" >&2
  $compose ps >&2 || true
  $compose logs --tail 40 api web >&2 || true
  exit 1
fi

# the previous images are what runs now: say so in `latest` too, so that a later `docker compose up` or deploy.sh
# starts from a known-good state (deploy.sh tags `latest` as `previous` before it builds)
for svc in api web; do docker tag "iris-$svc:previous" "iris-$svc:latest"; done
$compose ps
