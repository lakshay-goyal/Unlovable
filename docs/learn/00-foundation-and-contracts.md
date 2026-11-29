# 00 — Foundation and contracts

Feature `001-architecture-revamp`, spec 00. This spec adds almost no behaviour.
It gives every later spec a shared set of names, shapes and test fakes, so many
people (or agents) can build different parts at the same time.

## 1. The problem

The revamp is cut into about eighteen specs that run in parallel, each in its
own git worktree. Most of them need the same shared files: the database schema,
the shared types, the queue names, the backend server, `package.json` and
`bun.lock`. If two worktrees edit `packages/database/src/schema/auth.ts` at the
same time, merging them is painful. The migration history was also broken:
drizzle snapshots stopped at `0003`, so the next `db:generate` would have tried
to create `code_generation` again.

The fix is **contract-first**. One spec (this one) writes every shared shape
once. Later specs only fill in function bodies.

## 2. The new data model

```
 user ──< project ──< thread ──< turn ──> revision (result)
              │                   │
              │                   └── llm_call (one per model call)
              ├──< revision  (numbered 1, 2, 3 … per project; files in storage)
              └──< preview_session (one active sandbox per project)
```

- A **project** is one app a user is building. `head_revision_id` points at the
  current version of its files.
- A **thread** is a conversation inside a project (today: one "Main" thread).
- A **turn** is one request: create, edit, repair or revert. Only one turn per
  project may be `queued` or `running` (a partial unique index enforces it).
- A **revision** is an immutable snapshot of all project files after a turn.
- A **preview_session** is an E2B sandbox showing one revision.

## 3. Files in reading order

1. `packages/database/src/schema/projects.ts` — the six tables above.
2. `packages/shared-types/src/projects.ts` — DTOs, job payloads, project stream
   events.
3. `packages/shared-types/src/not-implemented-yet-error.ts` — the error stubs
   throw.
4. `packages/service-integrations/src/constants/queues.ts` — stream, group and
   key names.
5. `packages/service-integrations/src/plans/job-schemas.ts` — zod checks for job
   payloads.
6. `packages/durable-job-runtime/src/job-queue-types.ts` — queue, consumer,
   event stream and lock interfaces.
7. `packages/durable-job-runtime/src/testing/` — in-memory fakes of those.
8. `packages/generated-artifact-xml`, `packages/project-revisions` — new
   packages, mostly stubs.
9. `apps/code-generation-worker/src/config/service-config.ts` — validated
   settings.
10. `apps/code-generation-worker/src/features/jobs/codegen-job-router.ts` —
    picks the processor for each job kind.
11. `apps/backend/src/modules/projects/routes/projects.routes.ts` — every new
    route, each answering `501` until its spec lands.

## 4. Stubs and fakes

A **stub** is a function with the final name and signature whose body says who
builds it:

```ts
// Built by spec 02 of feature 001-architecture-revamp.
export function parseEditsXml(xml: string): ParsedEditsResponse {
  throw new NotImplementedYetError('parseEditsXml', 'spec 02');
}
```

Factories that run when a module loads (`createJobEventStreamWriter(...)`)
return a placeholder object instead of throwing, so the app still boots.

A **fake** is a small, working, in-memory version of a seam (Redis, Postgres,
E2B, OpenRouter). Tests use fakes instead of real services:
`InMemoryJobQueueProducer`, `InMemoryJobEventStream`, `FakeClock`,
`InMemoryRedisLockProvider`, `InMemoryRevisionStore`, `InMemoryTurnRepository`,
`InMemorySandboxGateway`, `FakeLlmStreamClient`.

## 5. Walk-through: what happens to a codegen job today

1. `apps/code-generation-worker/src/index.ts` calls
   `assertRequiredSecretsArePresent('codegeneration')` (a no-op until spec 14).
2. It reads `CODEGENERATION_ROLES` (default `codegen,preview,presence`).
3. `startCodegenJobConsumer()` is still a stub: it starts the old BLPOP worker,
   so approving a plan works exactly as before.
4. `startPreviewJobConsumer()` and `startPreviewKeepAliveLoop()` log
   `…not_implemented_yet` and return.
5. When spec 06 lands, the consumer reads `stream:jobs:codegen` instead, and
   `routeCodegenJobToProcessor` sends `codegen.create` to `processCreateJob`.

## 6. Reading the ownership table

`docs/features/001-architecture-revamp/workflow.md` lists which spec owns which
file. A wave-1 spec edits only the files it owns. If it needs a shared shape
that is missing, that is a change to spec 00's contracts, not a quiet edit.

## 7. Try it locally

```sh
bun install
bun test packages/shared-types packages/service-integrations packages/durable-job-runtime \
  packages/generated-artifact-xml packages/project-revisions apps/code-generation-worker apps/backend
docker compose up -d postgres redis
bun run --cwd packages/database db:migrate
bun run dev:local   # approve a plan: the preview loads as before
```

## 8. Glossary

- **Contract** — an agreed name and shape (type, table, route) other code relies
  on.
- **Redis Stream** — an append-only log in Redis; entries have ids like `12-0`.
- **Consumer group** — workers sharing one stream; each entry goes to one
  worker.
- **Lease** — a worker's claim on a job; it must renew it or another worker
  takes over.
- **Dead letter** — a job that failed too often, moved to `<stream>:dead`.
- **Idempotent** — running it twice has the same effect as running it once.
- **Partial unique index** — a unique rule that applies only to rows matching a
  condition (e.g. only active turns).
- **Baseline** — marking old migrations as applied on a database created before
  drizzle tracked them.
