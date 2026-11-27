#!/usr/bin/env bash
# PostToolUse hook for Edit|Write: formats the edited file with the repo's prettier. Never blocks.
f=$(jq -r '.tool_input.file_path // ""')
case "$f" in *.ts|*.tsx|*.js|*.mjs|*.cjs|*.css|*.md|*.json) ;; *) exit 0 ;; esac
case "$f" in */node_modules/*|*/_generated/*|*/.next/*|*/dist/*|*/.claude/*) exit 0 ;; esac
root="${CLAUDE_PROJECT_DIR:-$(pwd)}"
p="$root/node_modules/.bin/prettier"
[ -x "$p" ] && [ -f "$f" ] && "$p" --write --log-level silent "$f" >/dev/null 2>&1
exit 0
