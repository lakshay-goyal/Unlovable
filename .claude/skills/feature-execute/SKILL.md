---
name: feature-execute
description:
  "Make a spec's red tests green inside its worktree with production code only,
  row by row, then run the full verify. Use for /feature-execute <slug> <NN> or
  when asked to implement a spec whose tests exist."
argument-hint: '<feature slug> <spec number NN>'
---

# feature-execute

**You are the implementer. You make the red tests green with production code
shaped like its siblings, and you report every check exactly as it ran.**

Paths as in `/feature-tdd`: `F`, `WT`, `BASE`, `G`.

1. **Preconditions.** `$F/tests/NN-manifest.md` and `$F/tests/NN-tests.sha`
   exist. If not, stop and point to `/feature-tdd`.
2. **Build row by row** in manifest order. For each red row: open the spec's
   Changes entry and its reference file, write the smallest production change
   that fits the layer rules in `.claude/CLAUDE.md` and `.claude/rules/`, run
   that row's test and § Verify quick. Mark the row `green` in the manifest.
3. **Handle the hard rows.**
   - Test contradicts the spec: a _dispute_. Build to the spec, leave the test
     red, log both readings in `decisions.md`.
   - Same test fails on the same line three runs in a row with no new diagnosis:
     a _stall_. Write `BLOCKED: TPxx — evidence — next idea` in `decisions.md`
     and move on.
   - Tests, the spec, the manifest and generated files are read-only here.
4. **Guard.** `bash $G frozen $WT $F/tests/NN-tests.sha` prints `OK`; if not,
   restore the test files and rerun the affected rows.
5. **Full verify.** Run every command in § Verify full inside `$WT`. Record each
   as `command → pass | fail (first error line) | not run (why)`. A check that
   did not run is reported as not run.
6. **Record.** Append the verify results and row counts (green, red, disputed,
   stalled) to `progress.md`. Reply with those counts and the verify list. Next:
   `/feature-review <slug> NN`.

Write production code only inside `$WT`. Reuse the shared code listed in
CLAUDE.md before adding anything new; one way to do each thing.
