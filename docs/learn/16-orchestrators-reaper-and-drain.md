# 16 — Orchestrators: reaper, legacy drain and dead letters

Feature `001-architecture-revamp`, spec 16. The two orchestrators stop moving
jobs between Redis lists. They keep their WebSocket servers (mobile still reads
events through them) and take on three maintenance jobs instead: drain the old
lists on boot, fail rows that got stuck, and count dead-lettered jobs.

## 1. The problem

The old orchestrators popped a request from one Redis list and pushed it onto
another. If the push failed, or the process died between the two steps, the job
was simply gone:

```
 backend ── RPUSH ──> plans:requests
                          │
              orchestrator BLPOP  (job is now only in memory)
                          │
                   crash / push fails
                          │
                  plans:workers  (never receives it)  → the job is lost
```

Nothing ever noticed. A worker that crashed half-way left its row `running`, and
the client spun forever: there was no **reaper**. After specs 11 and 13 the
backend writes durable jobs straight to `stream:jobs:plan` /
`stream:jobs:codegen`, so the hop is not needed any more — but items already
sitting in the old lists at deploy time would be stranded.

## 2. The new flow

```
 boot ─┬─> legacy drain (once)
       │     plans:requests / plans:workers   ──> enqueue plan.generate on stream:jobs:plan
       │     codegen:requests / codegen:workers ──> fail the code_generation row ("approve again")
       │     codegen:restore                   ──> drop (logged)
       │
       ├─> reaper (every 60 s)      UPDATE … WHERE still active AND old … RETURNING
       │                              └─> one event per row that moved
       │
       ├─> dead-letter monitor (every 5 min)   XLEN stream:jobs:*:dead ──> GET /health
       │
       └─> WebSocket server + pub/sub fan-out  (unchanged)
```

## 3. Files in reading order

- `apps/code-generation-events-gateway/src/generation-events-gateway-config.ts`
  — thresholds, intervals, messages (with the "why 45 minutes" comment).
- `apps/code-generation-events-gateway/src/maintenance/schedule-maintenance-task.ts`
  — interval loop that never overlaps passes and survives errors.
- `.../maintenance/stale-codegen-rows.repository.ts` — the four conditional
  `UPDATE … RETURNING` statements.
- `.../maintenance/codegen-maintenance-events.ts` — "safe" publishing: log a
  failed publish, never stop the pass.
- `.../maintenance/stale-codegen-reaper.ts` — one reaper pass as numbered steps.
- `.../maintenance/legacy-list-drain.ts` — boot-time drain of the old codegen
  lists.
- `.../maintenance/dead-letter-monitor.ts` — `XLEN` of each watched dead-letter
  stream.
- `.../maintenance/start-maintenance.ts` — wires the three together; `index.ts`
  calls it.
- `apps/plan-events-gateway/src/{config,socket-registry,event-subscriber,server,index}.ts`
  — the old 199-line `index.ts`, split (same log stages).
- `apps/plan-events-gateway/src/maintenance/*` — the plan versions of the same
  pieces.

## 4. Why a conditional UPDATE makes the reaper safe

A reaper and a worker can race. Every reaper write repeats the "still active and
old" check inside the `UPDATE` itself and returns only the rows it changed:

```sql
UPDATE turn SET status = 'failed', failure_reason = 'stale_job', …
 WHERE (status = 'running' AND started_at < $cutoff)
    OR (status = 'queued'  AND created_at < $cutoff)
RETURNING id, project_id, code_generation_id;
```

Timeline of a race:

```
 t0  worker: turn still running (started 46 min ago)
 t1  worker: UPDATE turn SET status = 'completed'      ← wins
 t2  reaper: UPDATE … WHERE status = 'running' …       ← matches nothing
 t3  reaper: RETURNING is empty → publishes nothing
```

The same rule makes two orchestrator replicas harmless: the database lets only
one of them move each row, so each row gets exactly one event. Events are
published only for rows in `RETURNING`.

The thresholds are long on purpose: an LLM stream may take 10 min and spec 05
allows two continuations, so a healthy job can run ~30 min. Turns and codegen
rows get 45 min, preview creation 20 min, plans 15 min.

## 5. Walk-through: one reaper pass (codegen)

1. Read `now` from the clock and compute the three cutoffs.
2. `failStaleTurns` → for each moved turn publish `turn_failed` on the project
   stream; if the turn has a `code_generation_id`, `failCodeGenerationIfActive`
   and publish the legacy `error` when that row moved too.
3. `failStaleLegacyCodeGenerations` (rows without a turn) → legacy `error` each.
4. `failStalePreviewCreations` → `preview_failed` (`willRepair: false`) each.
5. Log `codegen.orchestrator.reaper.pass_completed` with the counts.

A failing publish or a failing follow-up update is logged and the pass goes on:
the rows already moved, so a later pass could never find them again.

## 6. Dead-letter streams

A job that fails every retry is moved by the consumer (spec 01) to
`<stream>:dead`. The monitor reads `XLEN` of each one every 5 minutes, logs
`<service>.dead_letters.present` when any is above zero, and `/health` answers:

```json
{
  "ok": true,
  "deadLetterCounts": {
    "stream:jobs:codegen:dead": 0,
    "stream:jobs:preview:dead": 0
  }
}
```

Inspect one by hand: `redis-cli XRANGE stream:jobs:codegen:dead - +`.

## 7. Try it locally

```bash
docker compose up -d postgres redis
bun test apps/code-generation-events-gateway apps/plan-events-gateway

# Legacy drain: push an old plan job, start the plan orchestrator, look for the log line.
redis-cli RPUSH plans:requests '{"jobId":"j1","planId":"<plan id>","userId":"<user id>","prompt":"todo app","techStack":"reactjs","mode":"plan","createdAt":"2026-01-01T00:00:00.000Z"}'
bun run --cwd apps/plan-events-gateway dev   # → orchestrator.legacy_drain.plan_requeued
redis-cli XLEN stream:jobs:plan            # → 1

# Reaper: make a turn look stuck, wait a minute, watch turn_failed on the project SSE.
psql … -c "update turn set status = 'running', started_at = now() - interval '50 minutes' where id = '<turn id>'"
curl localhost:3004/health
```

## 8. Glossary

- **Reaper** — a background loop that finds work left unfinished by a crashed
  process and marks it failed, so nothing waits forever.
- **Conditional update** — an `UPDATE` whose `WHERE` re-checks the state it
  expects; if someone else changed the row first, it changes nothing.
- **`RETURNING`** — Postgres returns the rows an `UPDATE` actually changed.
- **Dead-letter stream** — where a job goes after its last failed attempt, kept
  for a human to look at.
- **Drain** — pop every remaining item from a list until it is empty.
- **Idempotent** — running it twice has the same effect as running it once (a
  second drain or reaper pass finds nothing to do).
