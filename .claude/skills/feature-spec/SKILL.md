---
name: feature-spec
description:
  'Write one gated spec for one workflow task: EARS requirements, contracts,
  ordered changes, edge cases, TDD test plan. Use for /feature-spec <slug> <T-id
  | all> or when a task needs a spec before building.'
argument-hint: '<feature slug> <T01 | all>'
---

# feature-spec

**You are the spec writer. One task goes in; one spec comes out that another
engineer could build and test without asking a single question.**

Run the stages in order for each task (`all` = every task in `workflow.md`,
earlier waves first). A stage whose output already exists and passes is skipped,
so a rerun resumes.

1. **Brief.** Read the task's row in `workflow.md`, its P-lines in
   `progress.md`, `contracts.md`, `context.md` and `decisions.md`. If
   `specs/NN-<task>.md` exists and the check in move 5 prints `OK`, skip to the
   next task.
2. **Explore.** Open the reference example and every file the task changes.
   Write at most 150 lines of findings to `specs/NN-<task>.notes.md`, every fact
   as `path:line`.
3. **Cases.** Draft requirements in EARS form, numbered `R1..Rn`, each citing a
   P-id: `When <trigger>, the <component> shall <response>.` ·
   `While <state>, …` · `If <unwanted condition>, then the <component> shall …`
   · `The <component> shall …`. Add edge cases from this checklist where they
   apply: empty/missing input, max size, duplicate request, concurrent writers,
   wrong user or tenant, unauthenticated, downstream timeout/failure, retry and
   idempotency, partial failure mid-write, stale data. A case with no source in
   the PRD, contracts or code becomes an open question with a safe default,
   never an invented decision.
4. **Write** `specs/NN-<task>.md` from `template.md` (sibling file), reading
   only the notes, the cases, the template and the contracts.
5. **Check.** Run
   `bash .claude/skills/feature-spec/scripts/check-spec.sh docs/features/<slug>/specs/NN-<task>.md`.
   Fix every `BLOCK` line and rerun until it prints `OK`.
6. **Review.** Launch the `spec-reviewer` agent with only the spec path,
   `contracts.md`, and the reference files. Fix every contradiction or
   untestable row it returns, then rerun move 5.
7. **Record.** Append to `progress.md` (task, R count, test rows, check result);
   add `OPEN:` lines to `decisions.md`. Reply with the spec path(s), counts and
   open questions with defaults. Next: `/feature-worktree <slug> NN`.

Specs are for the engineer who builds the task. Contracts (SQL, schemas, types,
payloads) live only in the spec's Contracts section. Write only under
`docs/features/<slug>/`.
