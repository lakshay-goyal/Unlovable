#!/usr/bin/env bash
# PreToolUse hook for Bash: blocks commands that are destructive or belong to CI.
# Exit 2 = block; the message on stderr goes back to Claude.
cmd=$(jq -r '.tool_input.command // ""')

block() { echo "Blocked by .claude/hooks/guard-bash.sh: $1. Ask the user to run it themselves if it is really needed." >&2; exit 2; }

echo "$cmd" | grep -qE 'git[[:space:]]+push[^|;&]*(--force|-f([[:space:]]|$)|--force-with-lease)' && block "force push"
echo "$cmd" | grep -qE 'git[[:space:]]+reset[[:space:]]+--hard' && block "git reset --hard discards work"
echo "$cmd" | grep -qE 'git[[:space:]]+clean[[:space:]]+-[a-zA-Z]*f' && block "git clean deletes untracked files"
echo "$cmd" | grep -qE 'git[[:space:]]+(checkout|restore)[[:space:]]+(--[[:space:]]+)?\.([[:space:]]|$)' && block "discarding all working-tree changes"
echo "$cmd" | grep -qE 'git[[:space:]]+branch[[:space:]]+-D' && block "force-deleting a branch"
echo "$cmd" | grep -qE 'rm[[:space:]]+-[a-zA-Z]*r[a-zA-Z]*f?[[:space:]]+(/|~|\$HOME|\.\.?)([[:space:]]|/?$)' && block "recursive delete of a root, home or parent directory"
echo "$cmd" | grep -qiE '(drop[[:space:]]+(table|database|schema)|truncate[[:space:]]+table)' && block "destructive SQL"
echo "$cmd" | grep -qE 'terraform[[:space:]]+(apply|destroy)' && block "terraform apply/destroy runs in CI"
echo "$cmd" | grep -qE 'docker([[:space:]]+compose|-compose)[^|;&]*down[^|;&]*(-v|--volumes)' && block "removing docker volumes deletes local data"
echo "$cmd" | grep -qE 'docker[[:space:]]+(system|volume)[[:space:]]+prune' && block "docker prune affects other projects on this machine"
echo "$cmd" | grep -qE 'drizzle-kit[[:space:]]+push|db:push' && block "db:push force-syncs the schema; generate a migration instead"
echo "$cmd" | grep -qE 'e2b:build:[a-z:]*prod|build[.]prod[.]ts' && block "production E2B template builds run in CI"
echo "$cmd" | grep -qE 'docker[[:space:]]+push|aws[[:space:]]+ecr' && block "image pushes run in CI"
exit 0
