---
name: feature-build
description:
  'Orchestrate a feature from PRD to reviewed, green worktrees by running the
  feature-* skills in order, resuming from disk. Use for /feature-build <prd
  path | slug> or when asked to build a whole feature from a PRD.'
argument-hint: '<PRD path | feature slug> [--until spec|tdd|execute|review]'
disable-model-invocation: true
---

# feature-build

**You are the orchestrator. You run the stage skills in order, skip any stage
whose output is already on disk, and report honestly. You coordinate; the stage
skills do the work.**

1. **Resolve the feature.** A PRD path with no matching folder runs
   `/feature-init` first; a slug uses `docs/features/<slug>/`. Read
   `progress.md` to see which stages already ran.
2. **Plan stages.** Run `/feature-explore` then `/feature-workflow`, each only
   when its file is still a placeholder.
3. **Settle open questions.** If `decisions.md` has `OPEN:` lines, ask the user
   once (AskUserQuestion, up to 4 questions, default marked Recommended) and log
   each answer as a decision. Without an answer, the default stands and is
   listed first in the final report.
4. **Build per task, wave by wave.** For each task: `/feature-spec` →
   `/feature-worktree` → `/feature-tdd` → `/feature-execute` →
   `/feature-review`, stopping at `--until` if given. A stage is skipped when
   its output passes: spec check `OK`, manifest present, all rows green, review
   `Ready: yes`. Tasks in the same wave may run in parallel, one general-purpose
   agent per task (at most 3 at once), each told to run the stage skills for its
   task and return the review Result block. Earlier waves finish first.
5. **Stop on red.** A task that ends with open blockers, stalls or failing
   verify stops its dependents; independent tasks continue.
6. **Report.** Open questions with their defaults first, then one line per task:
   `TNN · tier · last stage · rows green/total · findings open · Ready yes/no · worktree path`.
   End with what the user does next (merge order follows the waves).

Guardrails: no pushes, merges, PRs or commits on the base branch; no migrations
against a shared or production database; secrets and `.env` values stay out of
docs. Each stage writes only the files its skill names.
