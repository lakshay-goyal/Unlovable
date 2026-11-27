#!/usr/bin/env bash
# Deterministic spec gate. Prints one BLOCK line per problem, or OK.
# Usage: check-spec.sh <path/to/spec.md>
set -u
spec="${1:?usage: check-spec.sh <spec.md>}"
[ -f "$spec" ] || { echo "BLOCK file not found: $spec"; exit 1; }

fail=0
block() { echo "BLOCK $*"; fail=1; }

for h in "## Problem" "## Requirements" "## Decisions" "## Contracts" "## Changes" \
         "## Edge cases" "## Test plan" "## Out of scope" "## Open questions" "## Verification"; do
  grep -qx "$h" "$spec" || block "missing heading: $h"
done

# Text between a heading and the next "## " heading. Prettier wraps markdown
# at 80 columns (.prettierrc proseWrap), so indented continuation lines are
# joined back onto their "- " bullet before any per-bullet check runs.
section() {
  awk -v h="$1" '$0==h{on=1;next} /^## /{on=0} on' "$spec" | awk '
    /^- /            { if (buf != "") print buf; buf = $0; next }
    /^ +[^ ]/ && buf != "" { line = $0; sub(/^ +/, " ", line); buf = buf line; next }
                     { if (buf != "") { print buf; buf = "" } print }
    END              { if (buf != "") print buf }'
}

reqs=$(section "## Requirements" | grep -oE '\*\*R[0-9]+\*\*' | tr -d '*' | sort -u)
[ -n "$reqs" ] || block "no requirements (**R1** ...)"

section "## Requirements" | grep -E '^- \*\*R[0-9]+\*\*' | grep -vE '\(P[0-9]+' \
  | sed 's/^/BLOCK requirement without P-id: /' | grep . && fail=1

plan=$(section "## Test plan")
for r in $reqs; do
  echo "$plan" | grep -qE "[(, ]$r[,) ]" || block "requirement $r has no test row"
done

echo "$plan" | grep -E '^- \*\*TP[0-9]+\*\*' | grep -vE '\(R[0-9]+' \
  | sed 's/^/BLOCK test row without R-id: /' | grep . && fail=1
echo "$plan" | grep -E '^- \*\*TP[0-9]+\*\*' | grep -v '`' \
  | sed 's/^/BLOCK test row without test file path: /' | grep . && fail=1

section "## Changes" | grep -qE '^[0-9]+\. `' || block "Changes lists no file paths"

grep -nE '\bTBD\b|\bTODO\b|<task name>|<trigger>' "$spec" \
  | sed 's/^/BLOCK unfilled placeholder at line /' | grep . && fail=1

[ "$fail" -eq 0 ] && echo "OK"
exit "$fail"
