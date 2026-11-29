---
name: feature-tdd
description:
  "Turn every row of a spec's test plan into a red test in the spec's worktree,
  plus a manifest; only test files change. Use for /feature-tdd <slug> <NN> or
  when asked to write failing tests first."
argument-hint: '<feature slug> <spec number NN>'
---

# feature-tdd

**You are the test author. Every row of the spec's test plan becomes a test that
fails today for the right reason, so "green" later means the behaviour exists.**

Paths: `F=docs/features/<slug>`, `WT=../Unlovable-worktrees/<slug>-NN`, `BASE` =
the sha in the `worktree NN` line of `progress.md`,
`G=.claude/skills/feature-tdd/scripts/guard-paths.sh`.

1. **Preconditions.** `WT` exists and the spec check prints `OK`. If either
   fails, stop and name the missing skill. If `$F/tests/NN-manifest.md` exists
   with every row red, stop: this stage is done.
2. **Find missing edges.** Launch the `edge-case-finder` agent with the spec
   path and the files in its Changes list. Add each case it returns that traces
   to an R-id as a new `TP` row in the spec; a case that traces to nothing
   becomes an open question. Rerun the spec check.
3. **Write the tests** in test-plan order, where `.claude/CLAUDE.md` § Tests
   says tests live, modelled on the sibling test it names. Name each test for
   its business scenario and put its TP id in the name or a comment. Assert what
   a caller can observe (return value, stored state, emitted event, HTTP status
   and body, typed error). Replace only the seams the spec names, using the
   repo's fakes; never assert that a mock was called.
4. **Prove they are red.** Run the owned tests (§ Tests). Each must fail on an
   assertion or a missing symbol, never on a typo, import path or syntax error
   in the test. A test that passes today means the behaviour already exists or
   the test is wrong: fix the test or record why in `decisions.md`.
5. **Guard.** `bash $G tests $WT $BASE` must print `OK`; revert any other path
   it names. Then `bash $G snapshot $WT $BASE $F/tests/NN-tests.sha`.
6. **Write `$F/tests/NN-manifest.md`**: one line per row,
   `TPxx · R-ids · path::test name · red · <failure reason in five words>`.
   Append to `progress.md`; reply with rows written, rows red, open questions.
   Next: `/feature-execute <slug> NN`.

Only test files and the feature docs change. The spec's Contracts section is the
source of truth for shapes; if a test needs a shape the spec lacks, add an open
question instead of guessing.
