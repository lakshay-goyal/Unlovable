#!/bin/bash
set -euo pipefail
umask 077

repo=$(cd -- "$(dirname -- "$0")/.." && pwd)
cd "$repo"
export UNLOVABLE_DEPLOY_STATE_DIR=${UNLOVABLE_DEPLOY_STATE_DIR:-"$HOME/.config/unlovable-deploy"}
state_dir=$UNLOVABLE_DEPLOY_STATE_DIR
mkdir -p "$state_dir"

github_repo=lakshay-goyal/Unlovable
mode=${1:-poll}

if [[ "$mode" != --release ]]; then
  exec 9>"$state_dir/deploy.lock"
  if ! /usr/bin/lockf -s -t 0 9; then
    echo "An Unlovable deployment or Terraform review is already running."
    exit 0
  fi
fi

check_release() {
  local origin=$1 expected_sha=$2 served
  served=$(curl -fsS --connect-timeout 5 --max-time 10 "$origin/api/release") || return 1
  [[ "$served" == "$expected_sha" ]] || return 1
  curl -fsS --connect-timeout 5 --max-time 10 "$origin/api/health" \
    | jq -e '.status == "ok"' >/dev/null || return 1
  curl -fsS --connect-timeout 5 --max-time 10 "$origin/health/ready" \
    | jq -e '.success and .data.database == "ok" and .data.redis == "ok"' >/dev/null
}

case "$mode" in
  poll|--refresh)
    git fetch --quiet origin main
    release=$(git rev-parse FETCH_HEAD)

    if [[ "$mode" == poll && -f "$state_dir/release.sha" && "$release" == "$(cat "$state_dir/release.sha")" ]]; then
      connector=$(docker ps --filter label=com.docker.compose.project=unlovable-production \
        --filter label=com.docker.compose.service=cloudflared --format '{{.ID}}')
      # Check local health before skipping a release that is already recorded.
      # The containers may have been removed while the release file survived.
      if [[ -n "$connector" ]] && (
        source "$state_dir/production.env" &&
        check_release "http://127.0.0.1:${UNLOVABLE_GATEWAY_PORT:-3401}" "$release"
      ); then
        exit 0
      fi
      echo "$(date -u +%FT%TZ) Recovering recorded release $release"
    fi

    runs=$(curl -fsS --max-time 20 --get \
      --data 'branch=main' --data 'event=push' --data "head_sha=$release" \
      "https://api.github.com/repos/$github_repo/actions/workflows/ci.yml/runs")
    if ! jq -e --arg sha "$release" \
      'any(.workflow_runs[]; .head_sha == $sha and .status == "completed" and .conclusion == "success")' \
      <<< "$runs" >/dev/null; then
      exit 0
    fi

    git checkout --quiet --detach "$release"
    /bin/bash scripts/deploy-mac.sh --release "$release"
    exit
    ;;
  --plan) ;;
  --release)
    # The polling process holds this descriptor throughout the release.
    if ! { true >&9; } 2>/dev/null || [[ ${2:-} != "$(git rev-parse HEAD)" ]]; then
      echo "Start a release through the CI-gated poller." >&2
      exit 1
    fi
    ;;
  *)
    echo "Usage: $0 [--plan|--refresh]" >&2
    exit 2
    ;;
esac

# The machine owner controls these files outside the checkout.
source "$state_dir/production.env"
if [[ ! ${UNLOVABLE_HOSTNAME:-} =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$ ]]; then
  echo "Set UNLOVABLE_HOSTNAME to the public hostname in production.env." >&2
  exit 1
fi
export UNLOVABLE_PUBLIC_URL="https://$UNLOVABLE_HOSTNAME"
export UNLOVABLE_PUBLIC_WS_URL="wss://$UNLOVABLE_HOSTNAME"
export UNLOVABLE_RELEASE_SHA=${2:-$(git rev-parse HEAD)}
export TF_DATA_DIR="$state_dir/terraform"
export TF_VAR_cloudflare_account_id="$(cat "$state_dir/cloudflare-account-id")"
export TF_VAR_cloudflare_zone_id="$(cat "$state_dir/cloudflare-zone-id")"
export TF_VAR_hostname="$UNLOVABLE_HOSTNAME"
tf_state="$state_dir/tunnel.tfstate"

terraform_tunnel() {
  CLOUDFLARE_API_TOKEN="$(cat "$state_dir/cloudflare-api-token")" \
    terraform -chdir=infra/mac-tunnel "$@"
}

compose() {
  docker compose --env-file "$state_dir/production.env" --env-file "$state_dir/providers.env" \
    -f compose.production.yaml "$@"
}

plan=$(mktemp "$state_dir/release.tfplan.XXXXXX")
token_file=$(mktemp "$state_dir/tunnel-token.XXXXXX")
trap 'rm -f "$plan" "$token_file"' EXIT

terraform_tunnel init -input=false -reconfigure -lockfile=readonly -backend-config="path=$tf_state"
terraform_tunnel plan -input=false -out="$plan" -no-color
# Scope the automatic apply to the three Unlovable resources and reject
# deletes and replacements. Apply exactly the plan that was reviewed.
terraform_tunnel show -json "$plan" | jq -e '
  all(.resource_changes[]?;
    (.address == "cloudflare_zero_trust_tunnel_cloudflared.unlovable"
     or .address == "cloudflare_zero_trust_tunnel_cloudflared_config.unlovable"
     or .address == "cloudflare_dns_record.unlovable")
    and all(.change.actions[]; . == "no-op" or . == "create" or . == "update"))
' >/dev/null
if [[ "$mode" == --plan ]]; then
  exit 0
fi

echo "$(date -u +%FT%TZ) Preparing checked release $UNLOVABLE_RELEASE_SHA"
app_services=(backend plan-orchestrator codegen-orchestrator web gateway)
UNLOVABLE_GENERATION_DISABLED=$(compose --profile generation config --format json | jq -r '
  if (.services["plan-generation"].environment.OPENROUTER_API_KEY | test("[^[:space:]]"))
    and (.services.codegeneration.environment.E2B_API_KEY | test("[^[:space:]]"))
  then 0 else 1 end
')
export UNLOVABLE_GENERATION_DISABLED
if [[ "$UNLOVABLE_GENERATION_DISABLED" == 0 ]]; then
  app_services+=(plan-generation codegeneration)
else
  echo "Releasing with AI generation and sandbox previews disabled."
fi

compose build migrate "${app_services[@]}"
if [[ "$(git ls-remote --exit-code origin refs/heads/main | cut -f1)" != "$UNLOVABLE_RELEASE_SHA" ]]; then
  echo "main advanced during the build. The next poll will check the new commit."
  exit 0
fi

compose up -d --wait --wait-timeout 120 postgres redis qdrant
compose run --rm -T --no-deps migrate
compose up -d --wait --wait-timeout 180 --no-build "${app_services[@]}"
if [[ "$UNLOVABLE_GENERATION_DISABLED" == 1 ]]; then
  compose --profile generation stop plan-generation codegeneration
fi

check_release "http://127.0.0.1:${UNLOVABLE_GATEWAY_PORT:-3401}" "$UNLOVABLE_RELEASE_SHA"
terraform_tunnel apply -input=false -no-color "$plan"
tunnel_id=$(terraform_tunnel output -raw tunnel_id)
printf 'Authorization: Bearer %s\n' "$(cat "$state_dir/cloudflare-api-token")" \
  | curl -fsS --connect-timeout 5 --max-time 20 --header @- \
    "https://api.cloudflare.com/client/v4/accounts/$TF_VAR_cloudflare_account_id/cfd_tunnel/$tunnel_id/token" \
  | jq -er '.result | select(type == "string" and length > 0)' > "$token_file"

if cmp -s "$token_file" "$state_dir/tunnel-token"; then
  compose --profile tunnel up -d --no-build cloudflared
else
  mv "$token_file" "$state_dir/tunnel-token"
  compose --profile tunnel up -d --no-build --force-recreate cloudflared
fi

for attempt in $(seq 1 36); do
  if check_release "$UNLOVABLE_PUBLIC_URL" "$UNLOVABLE_RELEASE_SHA"; then
    printf '%s\n' "$UNLOVABLE_RELEASE_SHA" > "$state_dir/release.next"
    mv "$state_dir/release.next" "$state_dir/release.sha"
    echo "$(date -u +%FT%TZ) Verified $UNLOVABLE_RELEASE_SHA at $UNLOVABLE_PUBLIC_URL"
    exit 0
  fi
  sleep 5
done

echo "Public release verification timed out for $UNLOVABLE_RELEASE_SHA." >&2
exit 1
