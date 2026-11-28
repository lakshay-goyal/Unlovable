#!/usr/bin/env bash
# Path guard for the TDD -> execution hand-over. Prints OK or one VIOLATION line per file.
#   guard-paths.sh tests    <worktree> <base-ref>          only test files changed since base
#   guard-paths.sh snapshot <worktree> <base-ref> <out>    write sha1 of every changed test file
#   guard-paths.sh frozen   <worktree> <snapshot-file>     test files still match the snapshot
set -u
# A path is a test path when it matches this regex (set per repo).
TEST_RE='(^packages/tests/|\.test\.tsx?$|\.spec\.tsx?$|(^|/)__tests__/|(^|/)__fixtures__/|(^|/)__test-helpers__/)'

mode="${1:?mode: tests|snapshot|frozen}"; wt="${2:?worktree path}"
[ -d "$wt" ] || { echo "VIOLATION worktree not found: $wt"; exit 1; }

changed() { # tracked changes vs base + untracked files, relative to worktree root
  { git -C "$wt" diff --name-only "$1"; git -C "$wt" ls-files --others --exclude-standard; } | sort -u
}

case "$mode" in
  tests)
    base="${3:?base ref}"; bad=0
    while IFS= read -r f; do
      [ -z "$f" ] && continue
      echo "$f" | grep -qE "$TEST_RE" || { echo "VIOLATION non-test path changed: $f"; bad=1; }
    done < <(changed "$base")
    [ "$bad" -eq 0 ] && echo "OK"; exit "$bad" ;;
  snapshot)
    base="${3:?base ref}"; out="${4:?snapshot output file}"
    changed "$base" | grep -E "$TEST_RE" | while IFS= read -r f; do
      [ -f "$wt/$f" ] && (cd "$wt" && shasum "$f")
    done > "$out"
    echo "OK $(wc -l < "$out" | tr -d ' ') test files snapshotted to $out" ;;
  frozen)
    snap="${3:?snapshot file}"
    [ -s "$snap" ] || { echo "VIOLATION snapshot missing or empty: $snap"; exit 1; }
    if (cd "$wt" && shasum -c --quiet "$snap" 2>&1); then echo "OK"; else echo "VIOLATION test files changed after red phase (see lines above)"; exit 1; fi ;;
  *) echo "unknown mode: $mode"; exit 2 ;;
esac
