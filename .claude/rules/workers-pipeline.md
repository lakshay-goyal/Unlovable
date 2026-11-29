---
paths:
  - 'apps/plan-generation-worker/**/*.ts'
  - 'apps/code-generation-worker/**/*.ts'
  - 'apps/plan-events-gateway/**/*.ts'
  - 'apps/code-generation-events-gateway/**/*.ts'
  - 'packages/durable-job-runtime/**/*.ts'
  - 'packages/service-integrations/src/plans/**/*.ts'
  - 'packages/service-integrations/src/constants/queues.ts'
---

# Worker and pipeline rules

- Queue and channel names live only in
  `packages/service-integrations/src/constants/queues.ts`; job/event types only
  in `@repo/service-integrations/plans`. Payloads read from Redis are parsed
  with zod before use.
- Every job ends in a final status (`completed` or `failed` with a typed reason)
  and a matching event; a crash path never leaves a row `running` forever.
- Handlers are idempotent per `jobId`: a replay does not duplicate rows, S3
  objects or sandboxes.
- Every LLM, HTTP and sandbox call has a timeout from config; LLM finish reasons
  other than a normal stop are failures.
- LLM prompts are named constants or builders beside their stage; model ids live
  in the worker's `config.ts`; outputs are parsed by a zod schema.
- Stage logic is a pure function with injected clients so it tests without
  Redis, Postgres, OpenRouter or E2B.
- Log with
  `logGenerationPipelineEvent(level, '<pipeline>.<stage>.<event>', { jobId, ... })`;
  never log secrets, full prompts or generated code bodies.
