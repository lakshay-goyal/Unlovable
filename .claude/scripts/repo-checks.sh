#!/usr/bin/env bash
# Mechanical repo checks on ADDED lines only (old debt is not reported).
# Usage: repo-checks.sh <worktree-or-repo-path> <base-ref>
# Prints one "FAIL <check>: <file>: <line>" per hit, or OK.
set -uo pipefail
wt="${1:?path}"; base="${2:?base ref}"
tmp=$(mktemp); trap 'rm -f "$tmp"' EXIT

# Collect "file<TAB>added line" for tracked changes and untracked files.
# pipefail: a bad base ref must fail loudly, not read as an empty diff and print OK.
git -C "$wt" diff -U0 "$base" | awk '
  /^\+\+\+ b\//{file=substr($0,7); next}
  /^\+\+\+ /{file=""; next}
  /^\+/{ if(file!="") print file "\t" substr($0,2) }' > "$tmp" \
  || { echo "FAIL repo-checks: git diff against $base failed"; exit 2; }
git -C "$wt" ls-files --others --exclude-standard | while IFS= read -r f; do
  [ -f "$wt/$f" ] && awk -v f="$f" '{print f "\t" $0}' "$wt/$f"
done >> "$tmp"
# Agent config and feature docs are not product code.
grep -vE '^([.]claude|docs/features)/' "$tmp" > "$tmp.f"; mv "$tmp.f" "$tmp"

fail=0
# check <name> <file-regex> <line-regex> [file-exclude-regex] [line-exclude-regex]
# Write regexes with [.] and [(] instead of backslashes (awk -v eats them).
check() {
  local hits
  hits=$(awk -F'\t' -v fr="$2" -v lr="$3" -v ex="${4:-^$}" -v lx="${5:-^$}" \
    '$1 ~ fr && $1 !~ ex && $2 ~ lr && $2 !~ lx {print $1 ": " $2}' "$tmp" | head -20)
  [ -n "$hits" ] && { echo "$hits" | sed "s/^/FAIL $1: /"; fail=1; }
  return 0
}

TS='[.](ts|tsx)$'
TESTS='[.](test|spec)[.]tsx?$|/__fixtures__/|/__tests__/|^packages/tests/'
check "no-console-log"      "$TS" 'console[.]log[(]' "$TESTS|^scripts/|^sandbox-templates/"
check "no-any"              "$TS" '(:[[:space:]]*any([^A-Za-z_]|$)|as any([^A-Za-z_]|$))' "$TESTS"
check "no-ts-ignore"        "$TS" '@ts-(ignore|nocheck)'
check "no-eslint-disable"   "$TS" 'eslint-disable'
check "no-focused-skipped"  "$TESTS" '[.](only|skip)[(]'
check "env-via-config"      "$TS" 'process[.]env[.]' "^packages/service-integrations/|config[.]ts$|/config/env[.]ts$|^packages/utils/src/(config|env)/|$TESTS|^scripts/|^sandbox-templates/|drizzle[.]config[.]ts$" 'NEXT_PUBLIC_|EXPO_PUBLIC_'
check "queue-names-in-config" '^apps/.*[.]ts$' "['\"](plans|codegen):[a-z]+['\"]" "$TESTS"
check "no-raw-error-in-backend" '^apps/backend/src/modules/.*[.]ts$' 'throw new Error[(]' "$TESTS"
check "no-direct-fetch-in-components" '^apps/(web/(app|features)|mobile/src/(app|features))/.*[.]tsx$' '(axios[.]|[^A-Za-z]fetch[(])' "$TESTS"
check "no-model-id-literal" '^apps/(plan-generation-worker|code-generation-worker)/.*[.]ts$' "['\"][a-z0-9-]+/[a-z0-9.-]*(gemini|flash|gpt|claude|kimi|llama)[a-z0-9.-]*['\"]" "config[.]ts$|$TESTS"


[ "$fail" -eq 0 ] && echo "OK"
exit "$fail"
