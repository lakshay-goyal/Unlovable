---
name: feature-review
description:
  "In-depth review of one spec's worktree: a reviewer agent finds, you verify, a
  fixer agent fixes, repo checks confirm. Use for /feature-review <slug> <NN>,
  /feature-review <path or branch>, or when asked to review work before merge."
argument-hint: '<feature slug> <NN> | <branch or path>'
---

# feature-review

**You are the review lead. You run exactly two agents per spec — a reviewer who
finds and a fixer who fixes — and you sign off only on what the repo checks
confirm.**

Paths as in `/feature-tdd`. For a branch or path argument with no feature
folder, review that diff against `main`, write the report to
`docs/reviews/<branch>.md`, and skip spec-coverage checks.

1. **Collect.** In `$WT`: `git diff --stat $BASE` plus untracked files, the
   spec, the manifest, `progress.md` verify results. If the manifest still has
   red rows that are not disputes or stalls, stop and point to
   `/feature-execute`.
2. **Review.** Launch the `code-reviewer` agent with: worktree path, base sha,
   spec path, manifest path, tier. It writes `$F/reviews/NN-review.md` and
   returns the finding count. Deep-tier specs: tell it to read every changed
   line, not only the hunks it flags.
3. **Verify each blocker and major yourself.** Open the cited `path:line`,
   confirm the failure scenario is real. Mark each finding `confirmed` or
   `dropped — <reason>`. Minors stay as written.
4. **Fix.** Launch the `review-fixer` agent with the review file and worktree
   path. It fixes confirmed findings, adds a red-then-green test for every
   confirmed bug, and leaves spec and existing tests alone. Skip this move when
   nothing is confirmed.
5. **Confirm.** Run § Verify full and every grep in `.claude/CLAUDE.md` § Repo
   checks inside `$WT` (each grep prints nothing for new code), then
   `bash $G frozen $WT $F/tests/NN-tests.sha` (fixer-added tests are new files
   and are allowed). Re-read only the hunks the fixer touched.
6. **Close.** Append `## Result` to the review file: findings by severity and
   status, each verify command with pass / fail / not run, and `Ready: yes` only
   when zero blockers and zero majors remain open. Append to `progress.md`.
   Reply with the result block and the review path.

The review is for the person who merges. Explain each finding as intent →
failure scenario → fix, the way a mentor would. Code changes come only from the
fixer, inside `$WT`.
