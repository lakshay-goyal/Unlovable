#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_DIR="${ROOT_DIR}/apps/docker/env"

CI_SECRET="${CI_SECRET:-ci-shared-secret-for-testing-only}"
CI_OPENROUTER_KEY="${CI_OPENROUTER_KEY:-ci-openrouter-placeholder}"
CI_E2B_KEY="${CI_E2B_KEY:-ci-e2b-placeholder}"
CI_AWS_ACCESS_KEY_ID="${CI_AWS_ACCESS_KEY_ID:-ci-aws-access-key}"
CI_AWS_SECRET_ACCESS_KEY="${CI_AWS_SECRET_ACCESS_KEY:-ci-aws-secret-key}"
CI_S3_BUCKET="${CI_S3_BUCKET:-ci-unlovable-artifacts}"

patch_env_file() {
  local file="$1"
  local sed_args=(
    -e "s/your_better_auth_secret_here/${CI_SECRET}/g"
    -e "s/your_openrouter_api_key/${CI_OPENROUTER_KEY}/g"
    -e "s/your_e2b_api_key/${CI_E2B_KEY}/g"
    -e "s/your_aws_access_key_id/${CI_AWS_ACCESS_KEY_ID}/g"
    -e "s/your_aws_secret_access_key/${CI_AWS_SECRET_ACCESS_KEY}/g"
    -e "s/your_s3_bucket_name/${CI_S3_BUCKET}/g"
    -e "s/your_google_client_id/ci-google-client-id/g"
    -e "s/your_google_client_secret/ci-google-client-secret/g"
    -e "s/your_google_web_client_id/ci-google-web-client-id/g"
    -e "s/your_github_client_id/ci-github-client-id/g"
    -e "s/your_github_client_secret/ci-github-client-secret/g"
  )

  if [[ "$(uname -s)" == "Darwin" ]]; then
    sed -i '' "${sed_args[@]}" "${file}"
  else
    sed -i "${sed_args[@]}" "${file}"
  fi
}

EXAMPLE_DIR="${ROOT_DIR}/packages/utils/src/env/examples"

for service in Backend Web PlanOrchestrator PlanGeneration CodegenOrchestrator CodeGeneration Mobile; do
  example="${EXAMPLE_DIR}/.env.${service}.example"
  target="${ENV_DIR}/$(basename "${example%.example}")"
  cp "${example}" "${target}"
  patch_env_file "${target}"
done

cat > "${ROOT_DIR}/.env" <<EOF
PLAN_STREAM_TOKEN_SECRET=${CI_SECRET}
CODEGEN_STREAM_TOKEN_SECRET=${CI_SECRET}
EOF

export PLAN_STREAM_TOKEN_SECRET="${CI_SECRET}"
export CODEGEN_STREAM_TOKEN_SECRET="${CI_SECRET}"

if [[ -n "${GITHUB_ENV:-}" ]]; then
  {
    echo "PLAN_STREAM_TOKEN_SECRET=${CI_SECRET}"
    echo "CODEGEN_STREAM_TOKEN_SECRET=${CI_SECRET}"
  } >> "${GITHUB_ENV}"
fi

echo "Docker CI environment files created in ${ENV_DIR}"
