# Contracts — 001-architecture-revamp

Seam map: every boundary the feature crosses, today vs after, with both sides
named. **Exact shapes (SQL, TypeScript, zod, payloads) live only in
`specs/00-foundation-contracts.md` § Contracts**; this file says who talks to
whom.

## HTTP (backend :3002, Better Auth session cookie, user-owned rows answer 404 for other users)

| Route                                                           | Today                                                          | After                                                                                                                                 | Owner                 | Callers              |
| --------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | -------------------- |
| `POST /api/plans`                                               | push `plans:requests` list                                     | XADD `stream:jobs:plan`; build mode creates project+thread+turn+codegen and XADD `stream:jobs:codegen`                                | T13                   | web, mobile          |
| `POST /api/plans/:id/approve`                                   | create codegen row, push list; second approve returns existing | creates project+thread+create-turn+codegen in one transaction, XADD codegen job; second approve returns existing (unchanged contract) | T13                   | web, mobile          |
| `GET /api/code-generations/:id`                                 | XML hydrated from S3/Postgres                                  | `artifactXml` built from the project's HEAD files; adds `projectId`, `turnId`                                                         | T13                   | web, mobile          |
| `GET /api/code-generations/:id/events`                          | SSE, DB-then-subscribe race, no ids                            | resumable SSE (`id:` + `Last-Event-ID`) over `stream:events:codegen:{id}`                                                             | T13 (uses T10 helper) | web                  |
| `POST /api/code-generations/:id/restore-preview`                | new sandbox per click                                          | idempotent `preview.ensure` for the linked project (lazy backfill for old rows)                                                       | T13                   | web                  |
| `GET /api/projects`, `GET /api/projects/:projectId`             | —                                                              | project list / detail                                                                                                                 | T10                   | api-client, T17      |
| `GET /api/projects/:projectId/turns`                            | —                                                              | conversation history                                                                                                                  | T10                   | api-client, T17      |
| `GET /api/projects/:projectId/revisions[/:revisionId[/diff]]`   | —                                                              | revision list, files, unified diff                                                                                                    | T10                   | api-client, T17      |
| `GET /api/projects/:projectId/events`                           | —                                                              | resumable project SSE                                                                                                                 | T10                   | T17                  |
| `POST /api/projects/:projectId/turns`                           | —                                                              | create edit turn (202), 409 when a turn is active                                                                                     | T11                   | T17                  |
| `POST /api/projects/:projectId/revisions/:revisionId/revert`    | —                                                              | new revision copying an older one (202)                                                                                               | T11                   | api-client           |
| `GET/POST /api/projects/:projectId/preview`                     | —                                                              | status / idempotent ensure                                                                                                            | T12                   | T17                  |
| `POST /api/projects/:projectId/preview/heartbeat`               | —                                                              | presence heartbeat, resumes paused previews                                                                                           | T12                   | T17                  |
| `POST /api/projects/:projectId/preview/stop`                    | —                                                              | stop preview                                                                                                                          | T12                   | api-client           |
| `GET /health/ready`                                             | —                                                              | DB + Redis check, 200/503                                                                                                             | T14                   | docker, deploy       |
| codeGeneration :3005 `POST /sandbox/heartbeat`, `/sandbox/stop` | E2B setTimeout / kill per codegen row                          | heartbeat writes `preview_session.last_heartbeat_at` for the linked project; stop kills the project's session                         | T09                   | web (legacy), mobile |

## Queues (Redis Streams, consumer groups; names in `packages/service-integrations/src/constants/queues.ts`)

| Stream                                                                                  | Producer(s)                                                         | Consumer group                                                 | Payload kinds                                      | Idempotency key                                                          |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------ |
| `stream:jobs:plan`                                                                      | backend (T13)                                                       | `plan-workers` (T15)                                           | `plan.generate`                                    | envelope `jobId` = `prompt_plan.job_id`                                  |
| `stream:jobs:codegen`                                                                   | backend (T11, T13), preview manager (T08, repair)                   | `codegen-workers` (T06 consumer → router → T06/T07 processors) | `codegen.create`, `codegen.edit`, `codegen.repair` | `jobId` = `turn.job_id` (unique)                                         |
| `stream:jobs:preview`                                                                   | backend (T12, T13), codegen worker (T06, T07), backend revert (T11) | `preview-workers` (T08)                                        | `preview.ensure`, `preview.stop`                   | `jobId` = `preview-ensure:{projectId}:{revisionId or warm}`, dedupe 60 s |
| `<stream>:dead`                                                                         | consumer after max attempts or permanent failure                    | read by T16 monitor                                            | original envelope + error                          | —                                                                        |
| Legacy lists `plans:requests`, `codegen:requests`, `codegen:workers`, `codegen:restore` | nobody after wave 1                                                 | T16 drains once at boot                                        | —                                                  | —                                                                        |

## Event streams (Redis Streams + pub/sub; dual write by `JobEventStreamWriter`)

| Stream key                                 | Pub/sub channel                         | Producers                                | Readers                                                                             |
| ------------------------------------------ | --------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------- |
| `stream:events:project:{projectId}`        | `project:events`                        | T06, T07, T08, T09, T11, T12             | backend project SSE (T10)                                                           |
| `stream:events:codegen:{codeGenerationId}` | `codegen:events` (existing)             | T06, T08 (legacy mirror), T13 (`queued`) | backend legacy SSE (T13), codegen orchestrator WS (unchanged, ignores extra fields) |
| —                                          | `plans:events` (existing, pub/sub only) | T15                                      | plan orchestrator WS (unchanged)                                                    |

Published pub/sub message = the event object plus `streamId` and `streamKey`
fields. Readers (SSE) strip those two fields before writing to a client, so a
live event and a replayed event have the same shape.

## DB (Postgres via drizzle; new file `packages/database/src/schema/projects.ts`, migration `0008`)

- New tables: `project`, `thread`, `turn`, `revision`, `preview_session`,
  `llm_call` (+ enums). All writes by: T13 (project/thread/turn create), T06/T07
  (turn status), T03 (revision + HEAD), T08 (preview_session, repair turn),
  T09/T12 (heartbeat, pause/stop), T05 (llm_call), T11 (edit/revert turns), T16
  (stale reaper).
- Changed tables (additive): `code_generation.project_id`,
  `code_generation.turn_id`; indexes on `prompt_plan(user_id, created_at)`,
  `code_generation(user_id, created_at)`, `code_generation(plan_id)`.
- Partial unique indexes: one active turn per project; one active preview
  session per project.

## S3 / local blob layout (T03)

`projects/{projectId}/revisions/{revisionId}/{snapshot.xml.gz,manifest.json,patch.diff}`,
`projects/{projectId}/threads/{threadId}/turns/{turnId}.xml`. Driver `s3` or
`local` (`.data/revisions/` in development).

## Shared package exports (fixed by T00; owners may add, never change or remove)

- `@repo/shared-types`: project DTOs, job payloads, project events (new
  `src/projects.ts`). Importers: backend, workers, api-client, web.
- `@repo/service-integrations`: stream/queue names and key builders, job/event
  zod schemas (`./plans`), `./env` required-secrets check. Importers: every
  service.
- `@repo/durable-job-runtime`: `RedisStreamJobQueue`, `RedisStreamJobConsumer`,
  `PermanentJobFailure`, `createJobEventStreamWriter`,
  `createJobEventStreamReader`, `RedisCommandLockProvider`, in-memory fakes
  under `./testing`. Importers: backend, codeGeneration, planGeneration,
  orchestrators.
- `@repo/generated-artifact-xml` (new): parsers/serializers. Importers:
  codeGeneration, revisions, backend.
- `@repo/project-revisions` (new): `RevisionStore`,
  `createRevisionStoreFromEnvironment`, edit engine, unified diff, in-memory
  fake. Importers: codeGeneration, backend.
- `@repo/backend-api-client`: new project/turn/revision/preview methods.
  Importers: mobile (later), web via T17.
