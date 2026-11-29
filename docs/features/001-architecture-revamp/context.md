# Context — 001-architecture-revamp

What exists today (commit on `feat/landing-polish-round-2`, code identical to
`main` for backend paths), what changes, and which reference to model on. Every
fact is `path:line`.

## Backend (`apps/backend`)

- Routes: `modules/plans/routes/plans.routes.ts:22-60` — create plan, list,
  latest, approve, get plan, get codegen, SSE events, restore preview.
  Registered in `src/server.ts:75-86`.
- Controller is 647 lines of mixed concerns (debt):
  `modules/plans/controllers/plans.controller.ts`.
  - Build mode creates a plan row + codegen row and pushes `codegen:requests`
    (`:93-190`).
  - Approve returns the existing generation forever (`:397-436`) — no edit path
    (P4).
  - SSE reads DB terminal state **then** subscribes to pub/sub (`:528-553`) —
    events in between are lost; no `id:` / `Last-Event-ID` (P6).
  - Restore pushes a new restore job every click, never kills the old sandbox
    (`:594-646`) (P6, P7).
- `PlanRepository` lives inside `services/plans.service.ts:33-160`; history
  query `getLatestCodeGenerationsForUser` selects every column incl. XML/jsonb
  (`:95-101`) (P7).
- Pub/sub fan-out to SSE: `services/code-generation-events.service.ts:13-82`.
- Response enrichment issues 24 h sandbox control tokens:
  `services/code-generation-response.service.ts:10-54`.
- Env without validation: `config/env.ts:12-33`. Errors:
  `errors/api-error.ts:1-65` (no 429/501). No rate limiting anywhere
  (`server.ts:75-86`).
- Reference to model new modules on: `plans.routes.ts` +
  `validators/plans.schema.ts` + `services/stream-url.service.ts` (small
  service).

## Code generation worker (`apps/code-generation-worker`)

- Entrypoint starts control server + worker: `src/index.ts:8-12`.
- Serial BLPOP loop, restore queue first: `features/codegen/worker.ts:32-123`.
  One job at a time (P6).
- `processJob` streams LLM while sandbox boots, parses, **persists before
  preview** (`jobs.ts:158-272`, persist at `:238`, preview at `:248-259`).
- Restore rebuilds from `record.files` (pre-repair code) and always creates a
  new sandbox: `jobs.ts:50-156`.
- LLM fetch: no AbortController, no `finish_reason`, `JSON.parse` per line
  unguarded: `openrouter.ts:44-138` (P7).
- Sandbox lifecycle: `sandbox-preview-runner.ts` — `secure: false` (`:117`),
  incremental sync reparses full XML every 2 s (`:241-259`),
  install+build+start+probe+repair loop (`:302-421`), repair context fills with
  starter files in insertion order and clips files (`:521-531`), repaired files
  only written to the sandbox (`:607`).
- Regex Bolt parser, CDATA ends at first `]]>`, unknown types become `shell`, no
  dedupe: `artifact-parser.ts:47-91`.
- DB writes unconditional (no `WHERE status=`): `repository.ts:26-129`; XML
  stored in Postgres **and** S3 (`:44-70`).
- Control server: `/sandbox/heartbeat` → `Sandbox.setTimeout(180 s)`;
  `/sandbox/stop` → kill: `sandbox-control-server.ts:144-241`. Token verified
  against `code_generation` row (`:88-142`).
- Starter merge helpers (path sanitising, package.json merge, infra files):
  `starter-files.ts:44-186`.
- Config: `features/codegen/config.ts:10-55` (model hard-coded `:13`).

## Plan worker (`apps/plan-generation-worker`)

- BLPOP loop `worker/runtime.ts:47-86`; processor `worker/processor.ts:14-178`;
  unconditional writes `worker/repository.ts:15-128`; pub/sub events
  `worker/events.ts:10-42`; LangChain model without timeout
  `query-intelligence/model.ts:12-23`.

## Orchestrators

- Codegen: `QueueRouter` pops `codegen:requests`, pushes `codegen:workers`; on
  push failure the job is logged and lost
  (`packages/durable-job-runtime/src/index.ts:215-254`); WS server
  `apps/code-generation-events-gateway/src/generation-events-websocket-server.ts:19-86`.
- Plan: same shape in one file `apps/plan-events-gateway/src/index.ts:43-199`.

## Shared packages

- Queue names: `packages/service-integrations/src/constants/queues.ts:6-14`.
  Token secrets fall back to public strings:
  `packages/service-integrations/src/constants/auth.ts:23-24`,
  `packages/service-integrations/src/plans/index.ts:66-83` (P7).
- Redis client (Bun `RedisClient`, list + pub/sub only):
  `packages/service-integrations/src/redis/index.ts:12-168`.
- S3 key not versioned, no checksum/compression:
  `packages/service-integrations/src/storage/s3-artifact-storage.ts:27-69`.
- Types (jobs, events, DTOs): `packages/shared-types/src/index.ts:155-552`;
  re-exported for workers by
  `packages/service-integrations/src/plans/index.ts:3-28`.
- DB: all tables in `packages/database/src/schema/auth.ts`; `prompt_plan`
  `:66-85`, `code_generation` `:87-116`; no indexes beyond PK/unique; status
  columns are free text.
- **Migration gap:** `packages/database/drizzle/meta/` has snapshots only up to
  `0003`; migrations `0004–0007` exist without snapshots, so `db:generate` would
  re-emit `code_generation` and `prompt_plan.query_*` columns.
  `baseline-migrations.ts:5-20` special-cases `0007`.
- No `*.test.ts` file exists anywhere in the repo.

## Clients (unchanged except optional spec 17)

- Web playground: restore on open
  `apps/web/features/playground/components/code-playground.tsx:530-541`;
  heartbeat every `heartbeatIntervalMs` to the control server `:550-584`;
  codegen SSE `:600-830`; "Ask for a change" composer never calls the backend
  (`:1164`, echo logic in the same component).
- Mobile preview heartbeats + stops on unmount:
  `apps/mobile/src/app/preview.tsx:85-121`; mobile uses orchestrator WebSockets
  for plan/codegen events.

## E2B SDK facts (e2b 2.28.0, `node_modules/e2b/dist/index.d.ts`)

- `Sandbox.create(template, { lifecycle: { onTimeout: 'pause' | 'kill', autoResume? } })`
  (`:6717-6730`, `:6812-6814`).
- `Sandbox.connect(sandboxId)` resumes a paused sandbox (`:8213-8222`);
  `Sandbox.getInfo(id)` → `state: 'running' | 'paused'` (`:6832`); static
  `setTimeout`, `pause`, `kill` (`:7055-7115`); `SandboxNotFoundError`
  (`:3065`).

## Libraries already in `node_modules` (hoisted)

- `zod@4.4.3` (planGeneration pins it; backend declares `^3.24.1`), `diff@8.0.4`
  (types bundled), `fast-xml-parser`, `sax`. Spec 00 declares `diff` and `zod`
  where new code needs them.

## What changes (by P-id)

- P2, P3: Preview Manager feature (ensure/apply/keep-alive/sweeper) with one
  live sandbox per project, E2B auto-pause, heartbeat-driven presence.
- P4, P5: projects/threads/turns/revisions tables; revision store;
  SEARCH/REPLACE engine; edit + repair worker; turns/revert/history API.
- P6, P7: durable Redis Streams queues with retry + DLQ + reclaim; resumable
  event streams for SSE; idempotent restore; LLM timeouts/finish_reason;
  conditional state writes; stale-job reaper; fail-fast secrets; rate limits;
  readiness.
- P8: `ContextSourceProvider` seam, `llm_call` ledger, model fallback.

## Main request path after the change

```mermaid
flowchart LR
  Client -->|POST /api/projects/:id/turns| Backend
  Backend -->|insert turn, XADD| CodegenJobs[(stream:jobs:codegen)]
  CodegenJobs --> EditWorker[codeGeneration · edits]
  EditWorker -->|SEARCH/REPLACE apply + diff| RevisionStore[(S3 snapshot + Postgres revision)]
  EditWorker -->|XADD preview.ensure| PreviewJobs[(stream:jobs:preview)]
  PreviewJobs --> PreviewManager[codeGeneration · preview]
  PreviewManager -->|write changed files, probe| E2B[E2B sandbox]
  EditWorker & PreviewManager -->|XADD + PUBLISH| Events[(stream:events:project:id)]
  Events -->|SSE with Last-Event-ID| Client
  Client -->|heartbeat every 30 s| Backend -->|last_heartbeat_at| Postgres[(preview_session)]
  KeepAlive[codeGeneration · presence loop] -->|extend timeout if present| E2B
```
