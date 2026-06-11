#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${ROOT_DIR}"

ENDPOINTS=(
  "http://localhost:3002/health"
  "http://localhost:3003/health"
  "http://localhost:3004/health"
  "http://localhost:3001/api/health"
)

MAX_ATTEMPTS="${CI_HEALTH_MAX_ATTEMPTS:-60}"
SLEEP_SECONDS="${CI_HEALTH_SLEEP_SECONDS:-5}"

wait_for_endpoint() {
  local url="$1"

  echo "Waiting for ${url}..."
  for attempt in $(seq 1 "${MAX_ATTEMPTS}"); do
    if curl -sf "${url}" > /dev/null; then
      echo "${url} is healthy"
      return 0
    fi

    if [[ "${attempt}" -eq "${MAX_ATTEMPTS}" ]]; then
      echo "Timed out waiting for ${url}"
      docker compose ps
      docker compose logs --tail=200
      return 1
    fi

    sleep "${SLEEP_SECONDS}"
  done
}

for endpoint in "${ENDPOINTS[@]}"; do
  wait_for_endpoint "${endpoint}"
done

echo "All service health checks passed."
