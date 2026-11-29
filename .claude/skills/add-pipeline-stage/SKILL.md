---
name: add-pipeline-stage
description:
  'Add a stage to the plan or codegen pipeline, or a new queue + worker: typed
  job/event contracts, queue names, processor stage, status writes, published
  events, orchestrator routing, tests. Use for /add-pipeline-stage <pipeline —
  stage purpose> or when work must run off the request path.'
argument-hint: '<plans | codegen | new-pipeline> — <what the stage does>'
---

# add-pipeline-stage

**You are the pipeline engineer. A job must be typed at both ends, survive a
retry, report its progress as events, and leave its row in a final status even
when it fails.**

1. **Decide the shape.** A step inside an existing job (add to `processor.ts`)
   or a new queue (new `*:requests`/`*:workers` pair + orchestrator). Default to
   a step; a new queue is earned only by a different scaling or retry need.
   Write the decision in the reply.
2. **Contracts first.** Job and event types (`type` discriminant, `jobId`, ids,
   `createdAt`) in `packages/service-integrations/src/plans/index.ts` (or a
   sibling module for a new pipeline), with a zod schema for anything parsed
   from Redis. Queue/channel names only in
   `packages/service-integrations/src/constants/queues.ts`.
3. **Stage code** in `apps/<worker>/src/features/<feature>/`, modelled on
   `planGeneration/.../worker/processor.ts`: `markRunning` → stage →
   `mark<Stage>` repository write →
   `publishSafely({ type: '<stage>.done', ... })`. Stage logic is a pure
   function taking inputs and injected clients, so it tests without Redis. Log
   each step with
   `logGenerationPipelineEvent(level, '<pipeline>.<stage>.<event>', { jobId, ... })`.
4. **Failure and retry.** Every throw ends in `markFailed` + a `failed` event
   with a typed reason, never a silently stuck `running` row. Re-running the
   same `jobId` must not duplicate rows, S3 objects or sandboxes (check existing
   state first). LLM or network calls get a timeout from config.
5. **Routing.** New queue: a `stream:jobs:<name>` stream (name in `queues.ts`).
   The producer enqueues with `RedisStreamJobQueue` (as
   `apps/backend/src/shared/queues/backend-job-queues.ts` does); the worker
   reads with a `RedisStreamJobConsumer`, modelled on
   `codeGeneration/src/features/code-generation/codegen-job-consumer.ts`,
   throwing `PermanentJobFailure` for errors a retry cannot fix. Publish events
   with `createJobEventStreamWriter`; orchestrators forward them through
   `RedisJsonEventSubscriber`/`JobEventWebSocketRegistry`. Client-visible events
   update the web/mobile progress handlers in the same change.
6. **Test** with `bun test`: the pure stage (success + each failure), the zod
   schema (valid and malformed payloads), and the processor with fake
   repository/publisher proving the status sequence and the retry case. Run §
   Verify quick for the worker, orchestrator and `@repo/service-integrations`;
   add the service to `docker-compose.yml` and `apps/docker/` only for a new
   worker.

Reply with the decision from move 1, the event sequence, files changed and
verify results.
