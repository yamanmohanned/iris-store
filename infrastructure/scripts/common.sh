# Shared by deploy.sh and rollback.sh (sourced, not run). Expects $compose to be set, e.g. compose="docker compose".

# true when the api and web containers exist and both report "healthy"
healthy() {
  ids="$($compose ps -q api web)"
  [ -n "$ids" ] || return 1
  for id in $ids; do
    [ "$(docker inspect --format '{{.State.Health.Status}}' "$id")" = "healthy" ] || return 1
  done
}

# wait_healthy <number of tries>: one try every HEALTH_POLL_SECONDS (5); returns 1 when still not healthy after the last one
wait_healthy() {
  tries=0
  until healthy; do
    tries=$((tries + 1))
    [ "$tries" -le "$1" ] || return 1
    sleep "${HEALTH_POLL_SECONDS:-5}"
  done
}
