# 06 — The create-generation worker on the durable queue

Feature `001-architecture-revamp`, spec 06. This spec moves "build a new app
from an approved plan" onto the durable job queue and makes the stored code the
same code the preview runs.

## 1. Why `BLPOP` lost jobs

The old worker pulled jobs with `BLPOP codegen:workers`. `BLPOP` removes the job
from Redis the moment a worker reads it. If that worker then crashed or was
redeployed halfway through, the job was simply gone, and the `code_generation`
row stayed `running` forever.

The new worker reads from the Redis stream `stream:jobs:codegen` as a member of
the consumer group `codegen-workers` (spec 01 runtime). Reading a job does not
delete it: the job stays **pending** for that worker until the worker
**acknowledges** it, which happens only after the handler finishes. If the
worker dies, the entry stays pending, and after `JOB_RECLAIM_IDLE_MS` another
worker reclaims it and runs it again. A job that keeps failing is retried with
backoff (`JOB_RETRY_DELAYS_MS`) and, after `JOB_MAX_ATTEMPTS`, moved to a
**dead-letter** stream. `markDeadLetteredCodegenJobAsFailed` then marks the turn
`failed` with reason `dead_letter`, so the user sees an error instead of a
spinner forever.

## 2. The picture

```
 backend (spec 13)
   │  XADD codegen.create
   ▼
 stream:jobs:codegen ──► codegen-job-consumer ──► codegen-job-router
                                                     │
                                                     ▼
                                       CreateGenerationJobProcessor
                                         │  1. turn queued → running
                                         │  2. claimed + turn_started events
                                         │  3. preview.ensure (warm)  ─────────┐
                                         │  4. LLM stream ─► xml_chunk events  │
                                         │  5. starter + generated = full app  │
                                         │  6. revision store: commit rev 1    │
                                         │  7. turn completed, row completed   │
                                         │  8. revision_committed, completed   │
                                         │  9. preview.ensure (apply rev 1) ───┤
                                         ▼                                     ▼
                                  stream:events:*                   stream:jobs:preview
                                  (browser reads)                   (preview manager, spec 08)
```

The warm job lets the sandbox boot while the model is still writing, so the
preview is ready sooner. The apply job tells the preview manager which revision
to show.

## 3. Why the revision is the full app

Before, only the model's files were saved, and the sandbox runner added the
starter files, merged `package.json` and restored shadcn files **inside the
sandbox**. The stored code and the running code were different. Now
`buildFullAppFilesFromStarterAndGeneratedFiles` does those same merges
**before** the commit:

1. Start from the starter project of the stack
   (`sandbox-templates/starters/...`).
2. Each generated file with a safe path replaces the starter file. Unsafe paths
   (`../../etc/passwd`, `node_modules/x.js`) are dropped and reported with a
   `stage_log` warning.
3. A generated `package.json` keeps the starter's dependencies it forgot.
4. Starter infrastructure files (`components/ui/*`, `hooks/*`, `tsconfig.json`)
   always win.

So revision 1 is exactly what the sandbox runs, and later edits (spec 07) start
from real code. No code is written to Postgres anymore: `artifact_xml`, `files`
and `actions` stay `NULL`.

## 4. Idempotent: running the same job twice is safe

A job can arrive twice (a retry, a reclaim after a crash). "Idempotent" means
the second run does no extra harm. The turn status decides what happens:

| Turn status when the job arrives | What the processor does                                                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `queued`                         | Normal run.                                                                                                                           |
| `running`                        | A crashed attempt is retried. The model runs again, but `commitRevision` is idempotent on the turn id and returns the first revision. |
| `completed`, `failed`, …         | `codegen.create.replay_skipped` is logged; nothing else happens.                                                                      |
| missing                          | `PermanentJobFailure`: dead-lettered at once, no retries.                                                                             |

Status updates are conditional
(`... WHERE status IN ('queued','assigned', 'running')`), so a late write can
never move a finished row back.

## 5. Which failures retry

- Model failures (timeout, truncated, provider error), no files in the reply and
  a revision conflict fail the turn **for good**: retrying would stream a
  second, different reply into the same browser view.
- Database or Redis errors are rethrown, so the queue retries the job.
- A failed preview enqueue or transcript save is only logged: the revision and
  turn are already saved, and the next heartbeat re-ensures the preview.

## 6. Watching it run

```
redis-cli XINFO GROUPS stream:jobs:codegen     # consumers, pending count, last delivered id
redis-cli XPENDING stream:jobs:codegen codegen-workers
redis-cli XRANGE stream:jobs:preview - + COUNT 5
```

Logs to grep for: `codegen.create.start`, `codegen.create.revision.committed`,
`codegen.create.failed`, `codegen.consumer.dead_letter.marked_failed`.

## Glossary

- **Consumer group** — a named set of workers sharing one stream; each entry is
  delivered to one member and stays pending until acknowledged.
- **Dead letter** — where a job goes after too many failed attempts, so it stops
  retrying but is not silently lost.
- **Idempotent** — doing it twice has the same effect as doing it once.
- **Warm sandbox** — a preview sandbox booted before the code exists, so it is
  ready when the first revision lands.
- **Revision** — one numbered, immutable snapshot of the whole app's files.
