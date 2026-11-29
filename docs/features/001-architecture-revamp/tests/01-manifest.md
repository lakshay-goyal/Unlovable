# Spec 01 test manifest — green phase (execute 2026-11-28)

Worktree `../Unlovable-worktrees/001-architecture-revamp-01`, base `347f6ea`
(spec 00; fast-forwarded from `de6286e`). Snapshot: `tests/01-tests.sha` (6 test
files, 2 helpers in `__tests__/`). 59 tests in package: 40 new red, 5 skip (no
Redis), 14 spec-00 tests pass.

- TP01 · R1 ·
  packages/durable-job-runtime/src/redis-command-client.test.ts::TP01 building a
  client does not connect, and closing an unused client does not throw · green
- TP01 · R1 ·
  packages/durable-job-runtime/src/redis-command-client.test.ts::TP01 a command
  is forwarded to Redis and its reply returned · green (real Redis via scratch
  copy; skips in-tree, see decisions execute 01)
- TP02 · R2 ·
  packages/durable-job-runtime/src/redis-stream-job-queue.test.ts::TP02 (2
  tests) · green
- TP03 · R2, R3 ·
  packages/durable-job-runtime/src/redis-stream-job-queue.test.ts::TP03 (3
  tests) · green
- TP04 · R4 ·
  packages/durable-job-runtime/src/redis-stream-job-queue.test.ts::TP04 when
  adding to the stream fails … · green
- TP05 · R5 ·
  packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts::TP05
  starting against a consumer group that already exists … · green
- TP06 · R6 ·
  packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts::TP06 a
  successful job gets a context … · green
- TP07 · R7 ·
  packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts::TP07 (2
  tests) · green
- TP08 · R8 ·
  packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts::TP08 a job
  that fails once is retried … · green
- TP09 · R9 ·
  packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts::TP09 a job
  that always fails is dead-lettered … · green
- TP10 · R9 ·
  packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts::TP10 a
  permanent failure … · green
- TP11 · R9 ·
  packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts::TP11 a
  poison entry and an invalid payload … · green
- TP12 · R9 ·
  packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts::TP12 a
  dead-letter callback that throws … · green
- TP13 · R10 ·
  packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts::TP13 a
  retry entry is held … · green
- TP14 · R11 ·
  packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts::TP14 (2
  tests) · green
- TP15 · R12 ·
  packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts::TP15
  stopping during a running job … · green
- TP16 · R6, R9 ·
  packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts::TP16 (2
  tests) · green
- TP17 · R13 · packages/durable-job-runtime/src/job-event-stream.test.ts::TP17
  (3 tests) · green
- TP18 · R14 · packages/durable-job-runtime/src/job-event-stream.test.ts::TP18
  asking to expire a stream later … · green
- TP19 · R15 · packages/durable-job-runtime/src/job-event-stream.test.ts::TP19
  (3 tests) · green
- TP20 · R16 ·
  packages/durable-job-runtime/src/redis-streams.integration.test.ts::TP20 a
  live subscriber … · green (real Redis via scratch copy; skips in-tree, see
  decisions execute 01)
- TP21 · R17 · packages/durable-job-runtime/src/redis-lock.test.ts::TP21 (3
  tests) · green
- TP22 · R18 · packages/durable-job-runtime/src/redis-lock.test.ts::TP22 (2
  tests) · green
- TP23 · R2, R6, R8, R13, R15 ·
  packages/durable-job-runtime/src/redis-streams.integration.test.ts::TP23 a job
  that fails once … · green (real Redis via scratch copy; skips in-tree, see
  decisions execute 01)
- TP24 · R6, R11 ·
  packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts::TP24 a
  successful job is not retried when its acknowledgement fails once · green
- TP25 · R12 ·
  packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts::TP25
  stopping while a retry waits … · green
- TP26 · R7, R11 ·
  packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts::TP26 a
  worker that lost its lease … · green
- TP27 · R9 ·
  packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts::TP27 (2
  tests) · green
- TP28 · R11 ·
  packages/durable-job-runtime/src/redis-streams.integration.test.ts::TP28 an
  entry left pending … reclaimed on real Redis · green (real Redis via scratch
  copy; skips in-tree, see decisions execute 01)
- TP29 · R10 ·
  packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts::TP29 a
  retry ten minutes away … · green
- TP30 · R16 ·
  packages/durable-job-runtime/src/redis-streams.integration.test.ts::TP30 a
  listener that throws … · green (real Redis via scratch copy; skips in-tree,
  see decisions execute 01)

Execute (2026-11-28): 54 pass, 5 skip, 0 fail in
`bun test packages/durable-job-runtime` (6 consecutive runs). The 5 in-tree
skips are the real-Redis tests: `__tests__/redis-availability.ts` sends `PING`
on a client with `enableOfflineQueue: false` before connecting, so it always
reports Redis unreachable. A scratch copy with a fixed helper passed TP01
(real), TP20, TP23, TP28, TP30 against a throwaway `redis:7-alpine` on :6390.
