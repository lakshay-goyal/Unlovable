# 01 — Durable job queues and event streams

Feature `001-architecture-revamp`, spec 01. This spec replaces "pop a job from a
Redis list" with Redis Streams, so a job survives a crash, and stores events so
a client that reconnects can catch up.

## 1. The problem

Every queue used to be a Redis list read with `BLPOP`. `BLPOP` removes the job
the moment it is read. If the worker then crashes, is redeployed, or fails to
hand the job on, the job is gone: nobody knows it existed. There were no
retries, no dead-letter queue, and events were pub/sub only, so an SSE client
that reconnected missed everything published while it was away.

```
 Before (list + BLPOP)                After (stream + consumer group)

 RPUSH job ──> [ list ]               XADD job ──> [ stream ]
                  │                                   │ XREADGROUP
              BLPOP (job removed)                     ▼
                  ▼                          pending list: job → worker A
              worker A                                │
                  │ crash                        worker A crashes
                  ▼                                   │ (lease not renewed)
              job is gone                             ▼
                                             XAUTOCLAIM by the reclaimer
                                                      ▼
                                             retry as attempt 2
```

## 2. The files, in reading order

1. `packages/durable-job-runtime/src/job-queue-types.ts` — the shapes (spec 00).
2. `redis-command-client.ts` — `send(command, args)` over Bun's `RedisClient`.
3. `redis-stream-job-queue.ts` — `enqueueJob`: dedupe key, then `XADD`.
4. `redis-stream-entry-parsers.ts` — turns stream replies into plain objects.
5. `redis-stream-job-commands.ts` — lease, acknowledge, retry, dead letter.
6. `redis-stream-job-consumer.ts` — read loops, reclaim loop, `stop()`.
7. `job-event-stream.ts` — store + announce events, read them back, subscribe.
8. `redis-lock.ts` — a lock only its owner can release.
9. `__tests__/fake-redis-command-client.ts` — an in-memory Redis for tests.

## 3. The life of one job

1. **Enqueue.** The backend calls `enqueueJob({ jobId, payload })`.
   `SET dedupe:<stream>:<jobId> 1 NX EX <seconds>` makes sure the same job id is
   only added once in the window. Then
   `XADD <stream> MAXLEN ~ 100000 * envelope <json>` adds the envelope
   `{ jobId, attempt: 1, enqueuedAt, availableAt, traceId, payload }`. If the
   `XADD` fails, the dedupe key is deleted so the caller can retry.
2. **Read.** Each worker loop runs
   `XREADGROUP GROUP <group> <worker> COUNT 1 BLOCK <ms> STREAMS <stream> >`.
   The entry is now _pending_ for that worker.
3. **Check.** A broken envelope or a payload that `parsePayload` rejects can
   never succeed, so it goes straight to the dead-letter stream.
4. **Wait (retries only).** If `availableAt` is in the future, the worker sleeps
   (at most 60 s), renewing the lease while it waits.
5. **Run with a lease.** While `handleJob` runs, a timer sends
   `XCLAIM <stream> <group> <worker> 0 <entryId> JUSTID` every
   `leaseExtendIntervalMs`. That resets the entry's idle time, so the reclaimer
   knows the worker is alive. A handler can also call `context.extendLease()`.
6. **Finish.**
   - Success: `XACK` then `XDEL`. The stream only holds open work.
   - Failure, attempts left: `XADD` a copy with `attempt + 1` and
     `availableAt = now + delay` (2 s, 10 s, 30 s), _then_ `XACK` + `XDEL`.
     Adding first means a crash in between runs the job twice instead of losing
     it; handlers are idempotent per `jobId`, so twice is safe.
   - `PermanentJobFailure`, or the last attempt: copy it to `<stream>:dead` with
     the error and time, call `onJobDeadLettered`, then `XACK` + `XDEL`.
7. **Crash.** If a worker dies, nobody renews its lease. After
   `reclaimIdleAfterMs` the reclaim loop takes the entry with `XAUTOCLAIM` and
   counts the crash as one failed attempt. A job that crashes its worker every
   time therefore ends in the dead stream instead of looping forever.
8. **Lost lease.** If a slow worker's entry was taken by the reclaimer and the
   worker then fails, it checks with `XCLAIM` whether it still owns the entry.
   It does not, so it leaves the retry to the reclaimer: one retry chain only.

## 4. Events that survive a reconnect

`appendEvent` stores the event with
`XADD <streamKey> MAXLEN ~ 5000 * event <json>` and then `PUBLISH`es
`{ ...event, streamId, streamKey }`. A client that reconnects sends the last id
it saw; the backend calls `readEventsAfter`, which runs
`XRANGE <key> (<lastId> + COUNT <n>` (the `(` means "strictly after"), and then
switches to live pub/sub, skipping live messages whose `streamId` it already
sent. If `PUBLISH` fails, the event is still stored, so the next catch-up finds
it.

`subscribeToChannel` uses its own connection, because a connection in subscribe
mode cannot send other commands. Bun reconnects a dropped socket but does not
replay `SUBSCRIBE`, so the reader subscribes again in `onconnect`.

Both `readEventsAfter` and `subscribeToChannel` take a required `parseEvent`
(the zod-backed `parsePlanStreamEvent`, `parseCodeGenerationStreamEvent` or
`parseProjectStreamEvent` from `@repo/validation-schemas`). An entry or message
that is not JSON, lacks `streamId`/`streamKey`, or fails `parseEvent` is logged
(`events.read.invalid_event` / `events.subscribe.invalid_message`) and skipped;
it is never thrown inside the listener. The job envelope itself is checked by
`jobEnvelopeSchema` before a consumer runs.

## 5. The lock

`acquireLock` stores a random token: `SET <key> <token> NX PX <ttlMs>`. Release
must only delete _our_ lock. "GET, compare, DEL" from the app has a gap: the
lock could expire and be taken by someone else between the GET and the DEL. So
release and extend run a tiny Lua script with `EVAL`; Redis runs a script in one
step, so nobody can change the key in between.

## 6. Try it locally

```
bun test packages/durable-job-runtime
docker compose up -d redis
REDIS_URL=redis://localhost:6379 bun test packages/durable-job-runtime/src/redis-streams.integration.test.ts
```

Watch a queue live:

```
redis-cli XINFO GROUPS stream:jobs:codegen
redis-cli XPENDING stream:jobs:codegen codegen-workers
redis-cli XRANGE stream:jobs:codegen:dead - +
```

## 7. Glossary

- **Stream** — an append-only log in Redis. Each entry has an id and fields.
- **Entry id** — `<milliseconds>-<sequence>`, e.g. `1764324000000-0`; ids only
  grow, so "after this id" is a clear question.
- **Consumer group** — a named reader of a stream that remembers what it handed
  out. Each entry goes to exactly one worker of the group.
- **Pending** — handed to a worker but not yet acknowledged.
- **Acknowledge** — `XACK`: "this entry is done", removing it from pending.
- **Lease** — the worker's claim on a pending entry, renewed with `XCLAIM`. An
  entry whose lease is not renewed is taken over by the reclaimer.
- **Dead letter** — a job that cannot succeed, parked in `<stream>:dead` for a
  person to look at.
- **Idempotent** — running it twice has the same effect as running it once.
