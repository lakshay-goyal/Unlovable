# Spec 01 — Durable job queues and event streams

Feature: 001-architecture-revamp · Task: T01 · Tier: deep · P: P6,P7 · Depends:
T00

## Problem

Every queue in the system today is a Redis list read with `BLPOP`
(`packages/service-integrations/src/redis/index.ts:71-115`). `BLPOP` removes the
job the moment it is read, so a worker crash, a deploy, or a failed hand-off
loses the job for good: the codegen worker pops and then runs a 10-minute job
(`apps/code-generation-worker/src/features/code-generation/worker.ts:32-64`),
and the orchestrator pops from the request list and only logs when the push to
the worker list fails (`packages/durable-job-runtime/src/index.ts:215-254`).
There are no retries, no backoff, no dead-letter queue and no way to see a
crashed job again. Events are pub/sub only
(`packages/service-integrations/src/redis/index.ts:117-163`), which is
at-most-once: an SSE client that reconnects loses whatever was published while
it was away
(`apps/backend/src/modules/plans/controllers/plans.controller.ts:528-553`).
There is also no lock primitive, so two workers can touch the same sandbox at
once.

When this task is done, `@repo/durable-job-runtime` has real implementations of
the stubs spec 00 created: a Redis Streams job queue with consumer groups,
deduplication, acknowledgement, retry with backoff, dead-lettering, crash
reclaim and lease extension; an event stream writer/reader that stores events in
a Redis Stream and announces them on pub/sub with their stream id; and a Redis
lock that only its owner can release.

## Requirements

- **R1** (P6) When `createRedisCommandClient(redisUrl)` is called, the
  pipeline-runtime package shall return a `RedisCommandClient` that connects
  lazily on the first `send`, forwards `send(command, args)` to Bun's
  `RedisClient.send`, and closes the socket on `close()`.
- **R2** (P6) When `RedisStreamJobQueue.enqueueJob` is called with a job id not
  seen within the deduplication window, the queue shall `SET` the deduplication
  key with `NX EX`, then `XADD` a JSON envelope
  `{ jobId, attempt: 1, enqueuedAt, availableAt, traceId, payload }` to its
  stream and return `{ status: 'enqueued', streamEntryId }`.
- **R3** (P6) If the deduplication key already exists, then the queue shall not
  add anything to the stream and shall return
  `{ status: 'duplicate', streamEntryId: null }`.
- **R4** (P6) If `XADD` fails after the deduplication key was set, then the
  queue shall delete the deduplication key and rethrow the error so the caller
  can retry.
- **R5** (P6) When `RedisStreamJobConsumer.start()` is called, the consumer
  shall create its consumer group with `XGROUP CREATE … 0 MKSTREAM`, treat a
  `BUSYGROUP` reply as success, and start `concurrency` read loops plus one
  reclaim loop.
- **R6** (P6) When a read loop receives an entry whose envelope and payload are
  valid and whose handler resolves, the consumer shall call `handleJob` with a
  `JobHandlerContext` and then `XACK` and `XDEL` the entry.
- **R7** (P6) While a handler is running, the consumer shall extend the entry's
  lease every `leaseExtendIntervalMs` with `XCLAIM … 0 <entryId> JUSTID`, and
  `context.extendLease()` shall do the same immediately.
- **R8** (P6) If a handler throws an error that is not a `PermanentJobFailure`
  and the envelope's `attempt` is below `maxAttempts`, then the consumer shall
  first `XADD` a copy with `attempt + 1` and `availableAt = now + delay` (delay
  from `retryDelaysMs`) and only then `XACK` + `XDEL` the original.
- **R9** (P7) If a handler throws a `PermanentJobFailure`, or fails on its last
  attempt, or the entry's envelope or payload cannot be parsed, then the
  consumer shall `XADD` the entry to `<stream>:dead` with the error and time,
  call `onJobDeadLettered`, and then `XACK` + `XDEL` the original.
- **R10** (P6) When an entry's `availableAt` is in the future, the consumer
  shall wait until that time (at most `MAXIMUM_RETRY_WAIT_MS`) while extending
  the lease, then run the handler.
- **R11** (P6) When an entry has been pending longer than `reclaimIdleAfterMs`
  (its worker crashed), the reclaim loop shall claim it with `XAUTOCLAIM` and
  treat it as one failed attempt (retry or dead-letter as in R8/R9).
- **R12** (P6) When `stop()` is called, the consumer shall stop reading new
  entries, wait up to `STOP_WAIT_FOR_IN_FLIGHT_JOBS_MS` for running handlers,
  close its command clients, and leave unacknowledged entries for reclaim.
- **R13** (P6) When `appendEvent` is called, the event stream writer shall
  `XADD` the event to the stream key with `MAXLEN ~ EVENT_STREAM_MAX_LENGTH`,
  then `PUBLISH` the event plus `streamId` and `streamKey` on the channel, and
  return the stream id.
- **R14** (P6) When `expireStreamLater` is called, the writer shall `EXPIRE` the
  stream key after the given number of seconds.
- **R15** (P6) When `readEventsAfter` is called, the event stream reader shall
  return the events strictly after `afterStreamId` (`'0-0'` = from the start) in
  stream order, at most `maxCount`, using `XRANGE <key> (<afterId> + COUNT`.
- **R16** (P6) When `subscribeToChannel` is called, the reader shall subscribe
  on a dedicated connection, re-subscribe after a reconnect, deliver each parsed
  message to `onMessage`, skip messages that are not valid JSON, and return an
  unsubscribe function.
- **R17** (P6) When `acquireLock` is called and nobody holds the key, the lock
  provider shall `SET <key> <token> NX PX <ttl>` and return a handle; if the key
  is held it shall return `null`.
- **R18** (P6) When a lock handle is released or extended, the lock provider
  shall only delete or extend the key if it still holds that handle's token
  (checked atomically with `EVAL`).

## Decisions

- Own small Redis Streams implementation instead of BullMQ — `decisions.md` D6.
- One stream entry has exactly one field, `envelope`, holding JSON. One field is
  easier to read in `redis-cli` and to parse than many fields.
- Retries are new entries (`XADD` copy with `attempt + 1`), not re-deliveries of
  the same entry. The attempt number then travels inside the envelope, so the
  consumer never has to call `XPENDING` to count deliveries — simpler to
  explain. Order is "add the retry first, acknowledge second": if the process
  dies between the two, the job runs twice (at-least-once), which handlers
  tolerate because they are idempotent per `jobId`; the reverse order could lose
  the job.
- Successful entries are deleted (`XDEL`) after `XACK`, so the job stream only
  holds work that is waiting or running. `MAXLEN ~ 100000` on `XADD` is a safety
  cap only.
- A reclaimed entry counts as a failed attempt, so a job that crashes its worker
  every time ends in the dead-letter stream instead of looping forever.
- Retry waiting happens inside the consumer (sleep until `availableAt`, capped
  at 60 s) instead of a separate delayed-job sorted set. One fewer moving part;
  the delays are short (2 s, 10 s, 30 s from `JOB_RETRY_DELAYS_MS`).
- Live pub/sub messages carry `streamId` and `streamKey`, so the backend SSE
  code (spec 10) can skip duplicates while it catches up from `XRANGE`.
  De-duplication is the caller's job; this package only provides the ids.
- Bun's `RedisClient` speaks RESP3, where `XREADGROUP` may come back as an
  object map instead of nested arrays. One small parser,
  `readStreamEntriesFromReply`, accepts both shapes.

## Contracts

Shared shapes (`JobEnvelope`, `JobQueueProducer`, `JobConsumerOptions`,
`JobHandlerContext`, `PermanentJobFailure`, `JobEventStreamWriter`,
`JobEventStreamReader`, `StoredStreamEvent`, `PublishedStreamEvent`,
`RedisLockProvider`, `RedisLockHandle`, `RedisCommandClient`, `Clock`) are fixed
in spec 00 § E and are not changed here.

Constants introduced by this spec (each in the file that uses it):

```ts
// redis-stream-job-queue.ts
export const JOB_STREAM_MAXIMUM_LENGTH = 100_000;
export const JOB_ENVELOPE_FIELD_NAME = 'envelope';
// redis-stream-job-consumer.ts
export const MAXIMUM_RETRY_WAIT_MS = 60_000;
export const STOP_WAIT_FOR_IN_FLIGHT_JOBS_MS = 30_000;
export const MINIMUM_RECLAIM_INTERVAL_MS = 5_000;
export const RECLAIM_BATCH_SIZE = 10;
// redis-command-client.ts
export const REDIS_COMMAND_CONNECTION_TIMEOUT_MS = 2_000;
// job-event-stream.ts
export const EVENT_FIELD_NAME = 'event';
```

Internal helpers (exported only for tests):

```ts
// redis-stream-job-consumer.ts
export type RawStreamEntry = {
  entryId: string;
  fields: Record<string, string>;
};
export function readStreamEntriesFromReply(reply: unknown): RawStreamEntry[];
export function readEnvelopeFromStreamEntry(
  entry: RawStreamEntry
): JobEnvelope<unknown> | null;
export function chooseRetryDelayMs(
  retryDelaysMs: readonly number[],
  attempt: number
): number;
export function buildWorkerName(prefix: string, loopIndex: number): string; // `${prefix}-${hostname}-${pid}-${loopIndex}`
```

Redis commands, exactly as sent (`send(command, args)`; every argument is a
string):

| Purpose         | Command                                                                                                                                             |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| dedupe          | `SET dedupe:<stream>:<jobId> 1 NX EX <seconds>` → `"OK"` or `null`                                                                                  |
| undo dedupe     | `DEL dedupe:<stream>:<jobId>`                                                                                                                       |
| enqueue / retry | `XADD <stream> MAXLEN ~ 100000 * envelope <json>`                                                                                                   |
| group           | `XGROUP CREATE <stream> <group> 0 MKSTREAM` (error containing `BUSYGROUP` = already exists)                                                         |
| read            | `XREADGROUP GROUP <group> <worker> COUNT 1 BLOCK <blockTimeoutMs> STREAMS <stream> >`                                                               |
| lease           | `XCLAIM <stream> <group> <worker> 0 <entryId> JUSTID`                                                                                               |
| done            | `XACK <stream> <group> <entryId>` then `XDEL <stream> <entryId>`                                                                                    |
| dead letter     | `XADD <stream>:dead MAXLEN ~ 100000 * envelope <json or raw> error <message> failedAt <iso> sourceEntryId <entryId>`                                |
| reclaim         | `XAUTOCLAIM <stream> <group> <reclaimer> <reclaimIdleAfterMs> 0-0 COUNT 10` → `[nextId, entries, deletedIds]`                                       |
| event append    | `XADD <streamKey> MAXLEN ~ 5000 * event <json>`                                                                                                     |
| event announce  | `PUBLISH <channel> <json of { ...event, streamId, streamKey }>`                                                                                     |
| event expiry    | `EXPIRE <streamKey> <seconds>`                                                                                                                      |
| event read      | `XRANGE <streamKey> (<afterId> + COUNT <maxCount>` (for `afterId = '0-0'` send `-` instead of `(0-0`)                                               |
| lock            | `SET <lockKey> <token> NX PX <ttlMs>`                                                                                                               |
| unlock          | `EVAL "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end" 1 <lockKey> <token>`                      |
| extend lock     | `EVAL "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('pexpire', KEYS[1], ARGV[2]) else return 0 end" 1 <lockKey> <token> <ttlMs>` |

Log stages (`logGenerationPipelineEvent` through the `log` option for the
consumer; the package-level logger for the others):

`queue.<groupName>.consumer.started`, `.entry.received`,
`.entry.invalid_envelope`, `.job.succeeded`, `.job.retry_scheduled`,
`.job.dead_lettered`, `.job.reclaimed`, `.lease.extend_failed`, `.read.failed`,
`.stopping`, `.stopped`; `queue.enqueue.duplicate`, `queue.enqueue.failed`;
`events.append.failed`, `events.subscribe.reconnected`,
`events.subscribe.invalid_message`; `lock.release.not_owner`. Fields are ids,
counts and error messages only — never payload contents.

## Changes

1. `packages/durable-job-runtime/src/__tests__/fake-redis-command-client.ts`
   (new, written in the TDD stage; `__tests__/` so the TDD path guard counts it
   as test code) — `FakeRedisCommandClient implements RedisCommandClient`: an
   in-memory model of exactly the commands in the table above. Strings in a
   `Map`, streams as arrays of `{ entryId, fields }` with ids `<counter>-0`,
   consumer groups with a pending map `entryId → { consumer, deliveredAtMs }`
   using an injected `Clock`, `published: { channel, message }[]`,
   `expiresInSeconds` map, the two `EVAL` scripts recognised by exact script
   text. Extra helpers: `failNextCommand(command, error)`,
   `pendingEntries(stream, group)`, `streamEntries(stream)`. Unknown commands
   throw `Error('FakeRedisCommandClient does not support <COMMAND>.')`.
2. `packages/durable-job-runtime/src/redis-command-client.ts` — replace the
   stub: `createRedisCommandClient(redisUrl)` builds
   `new RedisClient(redisUrl, { connectionTimeout: REDIS_COMMAND_CONNECTION_TIMEOUT_MS })`;
   `send` does `if (!client.connected) await client.connect();` then
   `return client.send(command, args)`; `close` calls `client.close()`. Modelled
   on `packages/service-integrations/src/redis/index.ts:28-64`.
3. `packages/durable-job-runtime/src/redis-stream-job-queue.ts` — replace the
   stub. Constructor stores options;
   `commandClient = options.createCommandClient?.() ?? createRedisCommandClient(options.redisUrl)`;
   `clock = options.clock ?? systemClock`. `enqueueJob(input)`:
   - Step 1:
     `seconds = input.deduplicateForSeconds ?? defaultDeduplicateForSeconds`;
     `reply = SET dedupe … NX EX seconds`; `reply === null` → log
     `queue.enqueue.duplicate` and return duplicate.
   - Step 2: build the envelope with
     `enqueuedAt = availableAt = clock.now().toISOString()`,
     `traceId = input.traceId ?? randomUUID()`.
   - Step 3: `XADD`; on error → `DEL` the dedupe key (ignore a failing DEL but
     log it), log `queue.enqueue.failed`, rethrow the original error.
   - Return `{ status: 'enqueued', streamEntryId: String(reply) }`.
4. `packages/durable-job-runtime/src/redis-stream-job-consumer.ts` — replace the
   stub with `RedisStreamJobConsumer<TPayload>`. Private methods, one job each:
   - `start()`: Step 1 `createConsumerGroupIfMissing()`; Step 2 for `loopIndex`
     in `0..concurrency-1` start `runReadLoop(loopIndex)` without awaiting it
     (keep the promise in `runningLoops`); Step 3 start `runReclaimLoop()`; log
     `.consumer.started`.
   - `runReadLoop(loopIndex)`: own command client,
     `workerName = buildWorkerName(prefix, loopIndex)`; `while (!isStopping)`:
     `XREADGROUP`; reply `null` → continue; for each entry →
     `await processStreamEntry(entry, workerName, client)`. A thrown Redis error
     → log `.read.failed`, `await sleep(1000)`, continue.
   - `processStreamEntry(entry, workerName, client)`:
     1. `envelope = readEnvelopeFromStreamEntry(entry)`; `null` →
        `moveEntryToDeadLetterStream({ envelope: null, rawEntry, errorMessage: 'The stream entry does not contain a valid job envelope.' })`,
        ack, return.
     2. `payload = parsePayload(envelope.payload)` in `try`; throws →
        dead-letter with the parse error message, ack, return.
     3. If `availableAt` is later than `clock.now()` →
        `waitUntilJobIsAvailable(envelope, entry, workerName, client)` (sleeps
        in steps of at most `leaseExtendIntervalMs`, extending the lease after
        each step, never longer than `MAXIMUM_RETRY_WAIT_MS` in total).
     4. Start the lease timer (`setInterval` → `extendEntryLease`); build the
        context `{ jobId, workerName, attempt, extendLease }`; add the job to
        `inFlightJobs`.
     5. `await handleJob({ ...envelope, payload }, context)` in `try`.
     6. Success → `acknowledgeAndDeleteEntry`; log `.job.succeeded` with
        `durationMs`.
     7. Error → `handleFailedAttempt(envelope, entry, error, client)`.
     8. `finally` → clear the timer, remove from `inFlightJobs`.
   - `handleFailedAttempt`:
     `isPermanent = error instanceof PermanentJobFailure`;
     `isLastAttempt = envelope.attempt >= maxAttempts`; if either → dead-letter
     (with `envelope`), call `onJobDeadLettered`, ack; log `.job.dead_lettered`.
     Otherwise → `scheduleRetry`: `XADD` the envelope with `attempt + 1` and
     `availableAt = now + chooseRetryDelayMs(retryDelaysMs, attempt)`, then ack;
     log `.job.retry_scheduled` with `nextAttempt` and `delayMs`. An error
     thrown by `onJobDeadLettered` is logged and swallowed (the entry is still
     acknowledged, so it is never re-run).
   - `runReclaimLoop()`:
     `intervalMs = Math.max(MINIMUM_RECLAIM_INTERVAL_MS, Math.floor(reclaimIdleAfterMs / 2))`;
     `while (!isStopping)`: sleep `intervalMs`; `XAUTOCLAIM`; for each reclaimed
     entry: log `.job.reclaimed`, read its envelope (invalid → dead-letter +
     ack), then
     `handleFailedAttempt(envelope, entry, new Error('The worker processing this job stopped before finishing it.'), client)`.
     The reclaimer name is `buildWorkerName(prefix, 'reclaimer')`.
   - `stop()`: `isStopping = true`; log `.stopping`; wait until `inFlightJobs`
     is empty or `STOP_WAIT_FOR_IN_FLIGHT_JOBS_MS` passed (poll every 250 ms
     with the injected `sleep`); close every command client; log `.stopped` with
     `abandonedJobs`.
   - `readStreamEntriesFromReply(reply)`: accepts `null`; an array of
     `[streamKey, entries]` pairs; or an object `{ [streamKey]: entries }`. Each
     entry is `[entryId, fieldsArray]` where `fieldsArray` is
     `[name1, value1, name2, value2, …]` — turn it into a plain object.
   - `readEnvelopeFromStreamEntry(entry)`: `JSON.parse` inside `try`; return the
     object only if `jobId` is a non-empty string, `attempt` a positive integer,
     `enqueuedAt`/`availableAt`/`traceId` strings and `payload` present; else
     `null`.
   - `chooseRetryDelayMs(delays, attempt)`:
     `delays[attempt - 1] ?? delays[delays.length - 1] ?? 0`.
5. `packages/durable-job-runtime/src/job-event-stream.ts` — replace the stubs.
   `createJobEventStreamWriter(redisUrl, createCommandClient?)` returns
   `{ appendEvent, expireStreamLater }`:
   - `appendEvent({ streamKey, pubSubChannel, event })`: Step 1 `XADD` →
     `streamId`; Step 2 `PUBLISH` `{ ...event, streamId, streamKey }`; if the
     `PUBLISH` fails, log `events.append.failed` with `stage: 'publish'` and
     still return the id (the event is safely stored; live listeners will see it
     on their next catch-up). An `XADD` failure is thrown to the caller (the
     callers' "publish safely" wrappers from spec 00 catch it).
   - `expireStreamLater`: `EXPIRE`.
     `createJobEventStreamReader(redisUrl, createCommandClient?)` returns
     `{ readEventsAfter, subscribeToChannel }`:
   - `readEventsAfter`: `XRANGE` with `-` when `afterStreamId === '0-0'`, else
     `(<afterStreamId>`; map each entry to
     `{ streamId, event: JSON.parse(fields.event) }`, skipping entries whose
     JSON is broken (log it).
   - `subscribeToChannel({ channel, onMessage })`: Step 1 create a new Bun
     `RedisClient` used only for this subscription; Step 2 set `onconnect` to
     re-issue `SUBSCRIBE` after a reconnect and `onclose` to log (copy the
     comment from `packages/service-integrations/src/redis/index.ts:135-152`, it
     explains why); Step 3 `subscribe(channel, handler)` where `handler` parses
     JSON in `try` (bad JSON → log `events.subscribe.invalid_message`, skip) and
     calls `onMessage`; Step 4 return
     `async () => { await subscriber.unsubscribe(channel); subscriber.close(); }`.
6. `packages/durable-job-runtime/src/redis-lock.ts` — replace the stub with
   `RedisCommandLockProvider`. `acquireLock({ lockKey, ttlMs })`:
   `token = randomUUID()`; `SET … NX PX`; `null` → return `null`; else return a
   handle whose `release()` runs the unlock script (result `0` → log
   `lock.release.not_owner`, do nothing else) and whose `extend(ttlMs)` runs the
   extend script and returns `result === 1`. The two scripts are named constants
   `RELEASE_LOCK_ONLY_IF_OWNER_SCRIPT` and `EXTEND_LOCK_ONLY_IF_OWNER_SCRIPT`
   with a comment explaining that Redis runs a script in one step, so nobody can
   change the key between the check and the delete.
7. `packages/durable-job-runtime/src/redis-stream-job-queue.test.ts`,
   `redis-stream-job-consumer.test.ts`, `job-event-stream.test.ts`,
   `redis-lock.test.ts`, `redis-command-client.test.ts` (new) — unit tests with
   the fake client, `FakeClock` and an instant `sleep`.
8. `packages/durable-job-runtime/src/redis-streams.integration.test.ts` (new) —
   one file exercising queue + consumer + events + lock against `REDIS_URL`; the
   whole `describe` is skipped when `PING` fails within 500 ms.
9. `docs/learn/01-durable-queues-and-event-streams.md` (new) — learning note.

## Edge cases

- **E1** Same `jobId` enqueued twice within the window → second call is a
  duplicate, stream length stays 1 (R3).
- **E2** `XADD` fails (Redis restarts) → dedupe key removed so the caller's
  retry is not mistaken for a duplicate (R4).
- **E3** Entry with broken JSON (poison message) → dead-lettered once, never
  handed to the handler, never retried (R9).
- **E4** Payload fails `parsePayload` → dead-lettered immediately, handler not
  called (R9).
- **E5** Handler throws a generic error on attempt 1 and succeeds on attempt 2 →
  one retry entry, then acknowledged; the dead stream stays empty (R8).
- **E6** Handler keeps failing → attempt 3 dead-lettered, `onJobDeadLettered`
  called once with the envelope (R9).
- **E7** Handler throws `PermanentJobFailure` on attempt 1 → dead-lettered
  without retry (R9).
- **E8** Worker dies mid-job (entry pending, idle > `reclaimIdleAfterMs`) →
  reclaim loop schedules attempt 2; a job that kills its worker every time ends
  in the dead stream after `maxAttempts` (R11).
- **E9** A long job (10 minutes) with lease extension is never reclaimed while
  its worker is alive (R7, R11).
- **E10** `stop()` while a job is running → no new reads; the running job
  finishes and is acknowledged; a job still running after 30 s stays pending for
  reclaim (R12).
- **E11** Group already exists (`BUSYGROUP`) → start succeeds (R5).
- **E12** Retry entry read before its `availableAt` → consumer waits, extending
  the lease, then runs it (R10).
- **E13** `onJobDeadLettered` throws → logged, entry still acknowledged (R9).
- **E14** `PUBLISH` fails after a successful `XADD` → id still returned, event
  readable through `readEventsAfter` (R13, R15).
- **E15** Reader asked for events after the newest id → empty list (R15).
- **E16** A lock expired and was taken by holder B; holder A calls `release()` →
  B's lock is untouched (R18).
- **E17** Subscriber connection drops and comes back → messages after the
  reconnect are delivered again (R16).
- **E18** Handler succeeds but `XACK` fails once → the job is not run again and
  ends removed from the stream (R6, R11).
- **E19** `stop()` while a retry waits for its `availableAt` → handler never
  runs, entry stays pending for reclaim (R12).
- **E20** A worker whose entry was reclaimed (lease lost) fails later → no
  second retry chain; only the reclaimer's retry exists (R7, R11).
- **E21** Entry with no `envelope` field, or envelope JSON that is `null`, a
  number or an array → dead-lettered once with a string `envelope` field (R9).
- **E22** `availableAt` ten minutes ahead → handler runs after at most
  `MAXIMUM_RETRY_WAIT_MS` (R10).
- **E23** Real Redis `XAUTOCLAIM` reply (`[nextId, entries, deletedIds]`) is
  parsed by the reclaim loop (R11).
- **E24** `onMessage` throws → logged, later messages still delivered (R16).

## Test plan

TDD order: helpers → queue → consumer → events → lock → integration.

- **TP01** (R1) The command client forwards a command to the underlying client
  and closing it closes the socket → reply returned, `close` observed on a tiny
  hand-written stand-in for Bun's client ·
  `packages/durable-job-runtime/src/redis-command-client.test.ts`
- **TP02** (R2) Enqueuing a new job adds one entry whose envelope has attempt 1,
  matching timestamps from the fake clock and the given payload → envelope JSON
  in the fake stream ·
  `packages/durable-job-runtime/src/redis-stream-job-queue.test.ts`
- **TP03** (R3, E1) Enqueuing the same job id twice reports a duplicate the
  second time and leaves one entry → statuses and stream length ·
  `packages/durable-job-runtime/src/redis-stream-job-queue.test.ts`
- **TP04** (R4, E2) When `XADD` fails the error is thrown and a second enqueue
  of the same id is accepted → error, then `enqueued` ·
  `packages/durable-job-runtime/src/redis-stream-job-queue.test.ts`
- **TP05** (R5, E11) Starting twice against an existing group succeeds and reads
  entries → handler receives the job ·
  `packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts`
- **TP06** (R6) A successful job is handed to the handler with a context
  carrying job id, worker name and attempt, then removed from the stream and the
  pending list → stream and pending empty ·
  `packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts`
- **TP07** (R7, E9) While a slow handler runs past several lease intervals the
  entry's idle time keeps resetting, so the reclaim loop never takes it →
  handler called exactly once ·
  `packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts`
- **TP08** (R8, E5) A job that fails once and then succeeds is retried as
  attempt 2 after the first retry delay and ends acknowledged with an empty dead
  stream → attempts seen `[1, 2]` ·
  `packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts`
- **TP09** (R9, E6) A job that always fails is dead-lettered on attempt 3 and
  the callback receives its envelope and error message → dead stream has one
  entry, callback called once ·
  `packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts`
- **TP10** (R9, E7) A permanent failure on attempt 1 is dead-lettered without a
  retry → attempts seen `[1]` ·
  `packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts`
- **TP11** (R9, E3, E4) A poison entry and an entry with an invalid payload are
  dead-lettered without calling the handler → handler never called, two dead
  entries · `packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts`
- **TP12** (R9, E13) A dead-letter callback that throws does not stop the entry
  from being acknowledged → pending list empty ·
  `packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts`
- **TP13** (R10, E12) A retry entry whose time has not come is held until the
  fake clock passes `availableAt` → handler start time ≥ `availableAt` ·
  `packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts`
- **TP14** (R11, E8) An entry left pending by a "crashed" worker for longer than
  the reclaim idle time is retried as the next attempt, and one that crashes
  every time ends in the dead stream → attempts and dead stream ·
  `packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts`
- **TP15** (R12, E10) Stopping during a running job lets it finish and be
  acknowledged, and no new entries are read afterwards → second entry stays in
  the stream ·
  `packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts`
- **TP16** (R6, R9) The reply parser understands both the array shape and the
  map shape of `XREADGROUP` replies, and the envelope reader rejects missing
  fields → parsed entries / `null` ·
  `packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts`
- **TP17** (R13, E14) Appending an event stores it and announces it with its
  stream id and key; a failing announce still returns the id → stored event,
  published message, returned id ·
  `packages/durable-job-runtime/src/job-event-stream.test.ts`
- **TP18** (R14) Asking to expire a stream later sets its expiry → fake expiry
  map value · `packages/durable-job-runtime/src/job-event-stream.test.ts`
- **TP19** (R15, E15) Reading after a given id returns only newer events in
  order, `'0-0'` returns all, and the newest id returns none → id lists ·
  `packages/durable-job-runtime/src/job-event-stream.test.ts`
- **TP20** (R16, E17) A live subscriber receives published events with stream
  ids, ignores a non-JSON message, and keeps receiving after a reconnect (skips
  without Redis) → received ids ·
  `packages/durable-job-runtime/src/redis-streams.integration.test.ts`
- **TP21** (R17) A free lock is acquired and a held lock returns null → handle /
  null · `packages/durable-job-runtime/src/redis-lock.test.ts`
- **TP22** (R18, E16) After a lock expires and someone else takes it, the old
  handle's release and extend leave the new holder's lock in place → key still
  holds the new token, `extend` returns false ·
  `packages/durable-job-runtime/src/redis-lock.test.ts`
- **TP23** (R2, R6, R8, R13, R15) End to end against real Redis: enqueue, a
  consumer that fails once then succeeds, events appended and read back (skips
  without Redis) → handler attempts `[1, 2]`, events returned ·
  `packages/durable-job-runtime/src/redis-streams.integration.test.ts`

- **TP24** (R6, R11, E18) A successful job whose acknowledgement fails once is
  not retried or dead-lettered and ends removed → attempts `[1]`, stream and
  pending empty ·
  `packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts`
- **TP25** (R12, E19) Stopping while a retry waits for its time leaves it
  pending and never runs it → handler never called, one pending entry ·
  `packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts`
- **TP26** (R7, R11, E20) A worker that lost its lease to the reclaimer and then
  fails does not schedule a second retry → attempts `[1, 2]` ·
  `packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts`
- **TP27** (R9, E21) The envelope reader returns `null` for non-object JSON and
  a missing field; such an entry is dead-lettered once and acknowledged →
  `null`, one dead entry ·
  `packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts`
- **TP28** (R11, E23) An entry left pending on real Redis is reclaimed and
  retried (skips without Redis) → attempts `[2]` ·
  `packages/durable-job-runtime/src/redis-streams.integration.test.ts`
- **TP29** (R10, E22) A retry ten minutes ahead runs before its `availableAt` →
  handler start < `availableAt` ·
  `packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts`
- **TP30** (R16, E24) A listener that throws still receives the next message
  (skips without Redis) → steps `[1, 2]` ·
  `packages/durable-job-runtime/src/redis-streams.integration.test.ts`

## Out of scope

- Wiring consumers into services — specs 06, 08, 15 (and backend producers in
  11, 12, 13).
- A dashboard for the dead-letter streams — spec 16 logs their length.
- Replaying dead-lettered jobs — a later operational tool.
- Removing `QueueRouter` and the old list helpers — spec 99.
- Changing `packages/durable-job-runtime/src/index.ts` exports — owned by
  spec 00.

## Open questions

- **Q1** (resolved) Spec 00's stub assertion now lives in
  `packages/durable-job-runtime/src/redis-stream-job-queue.test.ts`, which this
  spec owns and rewrites — blocks: nothing.
- **Q2** Should the dead-letter stream have its own retention? — default: same
  `MAXLEN ~ 100000` cap, no expiry; spec 16 reports its length — blocks:
  nothing.

- **Q3** TP01 asks for a hand-written stand-in for Bun's `RedisClient`, but
  `createRedisCommandClient(redisUrl)` has no seam and `mock.module('bun')`
  cannot replace the built-in. Should spec 00's contract gain an optional
  factory for the underlying client? — default: no; TP01 checks lazy
  construction plus a real-Redis round trip (skips without Redis) — blocks:
  nothing. Related: should `send` after `close()` reject instead of
  reconnecting? — default: unspecified, untested.
- **Q4** An unparseable `availableAt` (`new Date('x')` is `NaN`): run now or
  dead-letter? — default: unspecified, untested — blocks: nothing.
- **Q5** A `readEventsAfter` page made only of broken-JSON entries returns `[]`,
  which looks like "caught up" to an SSE resume. Expose skipped ids or keep
  reading? — default: unspecified (spec 10 may need it) — blocks: nothing.
- **Q6** Dedupe key set, then the process dies before `XADD` → the job id is
  refused as a duplicate for the whole window (24 h for codegen); a dead-
  lettered job cannot be re-enqueued either. Shorter window or clear on dead
  letter? — default: keep R2–R4 as written — blocks: nothing.
- **Q7** No client-side timeout around `XREADGROUP BLOCK`; a stuck socket stalls
  a read loop silently (the old client in
  `packages/service-integrations/src/redis/index.ts:74-108` guards against
  this). Add one? — default: no — blocks: nothing.
- **Q8** A malformed or trimmed `afterStreamId` (from `Last-Event-ID`) errors or
  returns `[]`. Validate here or in spec 10? — default: spec 10 — blocks:
  nothing.

## Verification

```
bun test packages/durable-job-runtime
bunx turbo run check-types --filter=@repo/durable-job-runtime
docker compose up -d redis && REDIS_URL=redis://localhost:6379 bun test packages/durable-job-runtime/src/redis-streams.integration.test.ts
bunx turbo run lint --filter='!mobile' && bun run format:check && bunx turbo run check-types --filter='!mobile' && bun test && bunx turbo run build --filter='!mobile'
bash .claude/scripts/repo-checks.sh .claude/worktrees/001-architecture-revamp-01 <base-sha>
```

`pipeline-runtime` has no lint script; say so in the report.

## How to write the code (beginner-friendly rules for this spec)

Follow `../coding-style.md`. The code must read like a first-year student's
first real project. For this spec in particular:

- Write every Redis command as one plain `send('XADD', [ … ])` line with a
  comment above it saying in English what the command does
  (`// Add the job to the end of the stream and get back its id.`). No command
  builders, no fluent APIs.
- `processStreamEntry` is a numbered list of small steps, each calling a helper
  with a long name (`moveEntryToDeadLetterStream`, `scheduleRetryForFailedJob`,
  `acknowledgeAndDeleteEntry`, `extendEntryLease`). None longer than 40 lines.
- Loops are `while (!this.isStopping)` with `try`/`catch` inside. No recursion,
  no event emitters, no async iterators.
- Explain "consumer group", "pending entry", "acknowledge" and "lease" in the
  file header comment of the consumer, in two sentences each.
- The fake Redis client is test code a beginner reads to learn what each command
  does: one small method per command, plain arrays and `Map`s.

## Learning note

Write `docs/learn/01-durable-queues-and-event-streams.md`: why `BLPOP` loses
jobs (a picture of "pop → crash → gone" next to "read → crash → reclaimed"),
what a Redis Stream and a consumer group are, the life of one job (enqueue →
read → lease → ack or retry or dead letter), how SSE resume uses stream ids, how
the lock works and why the release check must be atomic, how to watch it live
with `redis-cli XINFO GROUPS stream:jobs:codegen` and
`XRANGE stream:jobs:codegen:dead - +`, and a glossary (stream, entry id,
consumer group, pending, acknowledge, lease, dead letter, idempotent).
