# Spec 15 · test manifest (red phase, 2026-11-28)

Worktree: ../Unlovable-worktrees/001-architecture-revamp-15 · base
feat/001-architecture-revamp-00 @ 347f6ea · snapshot tests/15-tests.sha Run:
`bun test apps/plan-generation-worker` → 0 pass, 11 fail across 4 files (8 model
tests fail individually; processor, consumer and integration files fail at
import because their modules/exports do not exist yet). Postgres was not
running, so TP11/TP15 also skip once the module exists — rerun with
`docker compose up -d postgres`.

TP01 · R8, E4, E10 ·
apps/plan-generation-worker/src/features/plans/query-intelligence/model.test.ts::TP01
(4 tests: stalled invoke, shorter caller timeout, longer caller timeout, stalled
stream) · green TP02 · R8 ·
apps/plan-generation-worker/src/features/plans/query-intelligence/model.test.ts::TP02
(3 tests: subclass + 30 s constant, structured output parses, structured output
times out) · green TP03 · R2, E1 ·
apps/plan-generation-worker/src/features/plans/worker/plan-job-processor.test.ts::TP03
(5 tests: stage order, event identity, deltas, invalid query, running replay) ·
green TP04 · R3, E2 ·
apps/plan-generation-worker/src/features/plans/worker/plan-job-processor.test.ts::TP04
(2 tests: completed, failed) · green TP05 · R4, E4 ·
apps/plan-generation-worker/src/features/plans/worker/plan-job-processor.test.ts::TP05
(4 tests: meaning error, validation/design errors, non-Error throw, mark-failed
throws) · green TP06 · R5, E5 ·
apps/plan-generation-worker/src/features/plans/worker/plan-job-processor.test.ts::TP06
claim failure rejects · green TP07 · R7, E6 ·
apps/plan-generation-worker/src/features/plans/worker/plan-job-processor.test.ts::TP07
(2 tests: failed during meaning, failed during design) · green TP08 · R2, R4,
R5, E3 ·
apps/plan-generation-worker/src/features/plans/worker/plan-job-processor.test.ts::TP08
deleted plan;
apps/plan-generation-worker/src/features/plans/worker/plan-job-consumer.test.ts::TP08
(4 tests: envelope mapping, deleted plan, stage failure resolves, claim failure
rejects) · green TP09 · R6, E5, E8 ·
apps/plan-generation-worker/src/features/plans/worker/plan-job-consumer.test.ts::TP09
(3 tests: dead-letter fails plan, null envelope, never throws) · green TP10 ·
R1, R9, E9 ·
apps/plan-generation-worker/src/features/plans/worker/plan-job-consumer.test.ts::TP10
(5 tests: one consumer + options, payload parser, stop waits, stop idle, restart
after stop) · green TP11 · R2, R3, R7, E3, E6, E7 ·
apps/plan-generation-worker/src/features/plans/worker/plan-job-repository.integration.test.ts::TP11
(7 tests) · green TP12 · R4, R6, R7 ·
apps/plan-generation-worker/src/features/plans/worker/plan-job-processor.test.ts::TP12 +
apps/plan-generation-worker/src/features/plans/worker/plan-job-consumer.test.ts::TP12
· green TP13 · R6 ·
apps/plan-generation-worker/src/features/plans/worker/plan-job-consumer.test.ts::TP13
(2 tests: no planId, bad techStack) · green TP14 · R4 ·
apps/plan-generation-worker/src/features/plans/worker/plan-job-processor.test.ts::TP14
save and mark-failed throw · green TP15 · R7, E1 ·
apps/plan-generation-worker/src/features/plans/worker/plan-job-repository.integration.test.ts::TP15
running plan reclaimed · green TP16 · R8, E4 ·
apps/plan-generation-worker/src/features/plans/query-intelligence/model.test.ts::TP16
stream stalls after chunk · green TP17 · R1 ·
apps/plan-generation-worker/src/features/plans/worker/plan-job-consumer.test.ts::TP17
failed start forgotten · green

Test helpers (test code, snapshotted):
apps/plan-generation-worker/src/features/plans/worker/**tests**/in-memory-plan-job-repository.ts,
apps/plan-generation-worker/src/features/plans/worker/**tests**/plan-job-test-fixtures.ts.
