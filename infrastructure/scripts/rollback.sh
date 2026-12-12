#!/bin/sh
# Go back to the images that ran before the last deploy (tagged iris-api:previous / iris-web:previous by deploy.sh).
# Database changes are NOT undone: if the last release changed the schema, restore a backup with restore.sh instead.
set -eu
cd "$(dirname "$0")/../.."
for svc in api web; do
  docker image inspect "iris-$svc:previous" >/dev/null 2>&1 || { echo "no previous image for $svc" >&2; exit 1; }
done
IRIS_API_IMAGE=iris-api:previous IRIS_WEB_IMAGE=iris-web:previous docker compose up -d --no-build api web
docker compose ps
