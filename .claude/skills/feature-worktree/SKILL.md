---
name: feature-worktree
description: "Create the isolated git worktree a spec is built in, named with the spec number, set up so tests run. Use for /feature-worktree <slug> <NN> or before writing tests or code for a spec."
argument-hint: "<feature slug> <spec number NN>"
---

# feature-worktree

**You are the release engineer. Each spec gets its own clean checkout, so the main checkout never holds half-built code and two specs never collide.**

1. **Check the spec.** `docs/features/<slug>/specs/NN-*.md` exists and `bash .claude/skills/feature-spec/scripts/check-spec.sh <spec>` prints `OK`; otherwise stop and point to `/feature-spec`.
2. **Pick the base.** The integration branch named in `decisions.md` (`BASE: <branch>`), else `main`. If the spec depends on another spec (`Depends:` line), base on that spec's branch instead, and say so. A worktree starts from committed code: if `git status --short` shows uncommitted changes in files the spec's Changes list touches, stop and ask the user to commit or stash them.
3. **Create or reuse.** Path `.claude/worktrees/<slug>-NN`, branch `feat/<slug>-NN`. If `git worktree list` already shows it, reuse it. Otherwise:
   `git worktree add .claude/worktrees/<slug>-NN -b feat/<slug>-NN <base>`
4. **Set it up** with the steps in `.claude/CLAUDE.md` § Worktree setup (install, env files). Done when that section's smoke command passes inside the worktree.
5. **Record.** Append to `progress.md`: `worktree NN · path · branch · base <ref> @ <short sha>`. That sha is the base every later guard diffs against. Reply with path, branch, base. Next: `/feature-tdd <slug> NN`.

Feature docs stay in the main checkout under `docs/features/`; code changes happen only inside the worktree. No pushes, merges or commits on the base branch.
