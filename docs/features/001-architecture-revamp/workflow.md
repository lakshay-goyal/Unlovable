# Workflow — 001-architecture-revamp

How to read this file: spec **00** runs first and alone. It writes every shared
shape and wires every shared file, with stubs that keep today's behaviour. Then
specs **01–17** run at the same time, each in its own worktree, each touching
only the files in its row of the ownership table. Spec **99** runs last, after
all of wave 1 is merged, to delete dead legacy code and run the end-to-end smoke
test.

Coding rules for every task: `coding-style.md`. Every task also writes
`docs/learn/NN-<topic>.md`.

## Tasks

- **T00 Foundation and contracts** — app: all · P: P1,P6,P8,P9,P10,P12,P13 ·
  tier: deep · depends: — · spec: specs/00-foundation-contracts.md DB tables +
  migration, shared types, queue/stream names, job/event schemas, interfaces,
  stubs, in-memory fakes, env config, route registration, package skeletons, new
  dependencies; proven by schema/contract tests and a green full verify with
  unchanged behaviour.
- **T01 Durable job queues and event streams** — app:
  packages/durable-job-runtime · P: P6,P7 · tier: deep · depends: T00 · spec:
  specs/01-durable-queues-and-event-streams.md Redis Streams consumer groups
  with retry, backoff, dead-letter, reclaim and lease extension; resumable event
  streams; Redis lock; proven by tests against a fake command client and an
  optional real-Redis integration test.
- **T02 Shared artifact XML package** — app: packages/generated-artifact-xml ·
  P: P4,P5,P7 · tier: standard · depends: T00 · spec:
  specs/02-artifact-xml-package.md Safe Bolt parser (CDATA, dedupe, truncation),
  incremental parser, snapshot@2 and turn XML serializers, edits XML parser;
  proven by fixture tests.
- **T03 Revision storage and commit** — app: packages/project-revisions · P:
  P4,P5,P6 · tier: deep · depends: T00 · spec:
  specs/03-revision-storage-and-commit.md S3 and local-disk blob storage,
  write-once revision layout, gzip + sha256 + manifest, idempotent commit
  transaction that moves HEAD; proven by tests with in-memory blob storage and a
  fake repository.
- **T04 SEARCH/REPLACE edit engine and unified diff** — app:
  packages/project-revisions · P: P4 · tier: standard · depends: T00 · spec:
  specs/04-search-replace-edit-engine.md Exact → whitespace → fuzzy matching,
  per-file atomic apply, canonical unified diff; proven by table tests and
  round-trip property tests.
- **T05 Reliable LLM stream client** — app: apps/code-generation-worker · P:
  P6,P7,P8 · tier: deep · depends: T00 · spec:
  specs/05-reliable-llm-stream-client.md OpenRouter streaming with idle/total
  timeouts, finish_reason handling, continuation, fallback model, safe parsing,
  `llm_call` ledger; proven by tests with a fake fetch.
- **T06 Create-generation worker on durable queue** — app:
  apps/code-generation-worker · P: P2,P5,P6,P7 · tier: deep · depends: T00 ·
  spec: specs/06-codegen-create-worker.md Codegen consumer loop, create
  processor that commits revision 1 (full app) instead of writing XML to
  Postgres, warm + apply preview jobs, conditional writes; proven by processor
  tests with fakes.
- **T07 Edit and repair worker** — app: apps/code-generation-worker · P:
  P4,P5,P8 · tier: deep · depends: T00 · spec:
  specs/07-codegen-edit-and-repair-worker.md Context builder with
  `ContextSourceProvider` seam, SEARCH/REPLACE prompt, apply pipeline with
  self-correct and single-file rewrite fallback, repair turns from preview
  errors; proven by processor tests with recorded LLM fixtures.
- **T08 Preview manager worker** — app: apps/code-generation-worker · P:
  P2,P6,P7 · tier: deep · depends: T00 · spec:
  specs/08-preview-manager-worker.md E2B gateway, `preview.ensure` (lock →
  connect/resume/create, kill old, one per project), apply changed files,
  install-on-hash-change, probe, repair trigger, legacy event mirror; proven by
  tests with the in-memory sandbox gateway.
- **T09 Preview presence, keep-alive and idle sweeper** — app:
  apps/code-generation-worker · P: P3,P6 · tier: deep · depends: T00 · spec:
  specs/09-preview-presence-keepalive.md Keep-alive loop that extends sandboxes
  only while users are present, pause/kill sweeper, control server rewritten to
  the session model; proven by loop tests with a fake clock.
- **T10 Projects read API and resumable project SSE** — app: apps/backend · P:
  P5,P6 · tier: standard · depends: T00 · spec:
  specs/10-backend-projects-read-api.md List/get projects, turns history,
  revisions, files, diff; resumable SSE helper with `Last-Event-ID`; proven by
  service tests and an SSE helper test.
- **T11 Turns API: edit prompts and revert** — app: apps/backend · P: P4,P5,P6 ·
  tier: deep · depends: T00 · spec: specs/11-backend-turns-api.md `POST /turns`
  (one active turn per project, quota, durable enqueue), synchronous revert;
  proven by service tests.
- **T12 Preview API: ensure, heartbeat, status, stop** — app: apps/backend · P:
  P2,P3,P6 · tier: standard · depends: T00 · spec:
  specs/12-backend-preview-api.md Idempotent ensure, presence heartbeat that
  resumes paused previews, stop; proven by service tests.
- **T13 Legacy plans module bridge** — app: apps/backend · P: P2,P3,P5,P6,P7 ·
  tier: deep · depends: T00 · spec: specs/13-backend-legacy-plans-bridge.md
  Approve/build mode create project+thread+turn and enqueue durable jobs,
  restore becomes idempotent ensure, codegen SSE becomes resumable, history
  query selects explicit columns, code view built from HEAD, lazy backfill of
  old generations, controller split; proven by service tests.
- **T14 Security, limits and readiness** — app: packages/service-integrations +
  apps/backend · P: P6,P7 · tier: deep · depends: T00 · spec:
  specs/14-security-limits-readiness.md Fail-fast secrets in production, Redis
  rate limits, per-user active-generation quota, readiness probe; proven by unit
  tests.
- **T15 Plan worker reliability** — app: apps/plan-generation-worker · P: P6,P7
  · tier: standard · depends: T00 · spec: specs/15-plan-worker-reliability.md
  Durable consumer, conditional status writes, LLM timeouts, graceful shutdown;
  proven by processor/repository tests with fakes.
- **T16 Orchestrators as maintenance services** — app:
  apps/plan-events-gateway + apps/code-generation-events-gateway · P: P6,P7 ·
  tier: standard · depends: T00 · spec: specs/16-orchestrators-maintenance.md
  Remove job routing, add stale-job reaper, dead-letter monitor, legacy list
  drain; WebSocket fan-out unchanged; proven by reaper tests with a fake clock.
- **T17 Web wiring for edits and presence (optional)** — app: apps/web · P:
  P3,P4,P11 · tier: light · depends: T00 · spec:
  specs/17-web-edit-and-presence-wiring.md Composer calls `POST /turns`, project
  SSE drives file refresh, heartbeat goes to the backend presence endpoint;
  proven by hook tests.
- **T99 Integration and cleanup** — app: all · P: P6,P9,P10,P12 · tier: standard
  · depends: T00–T17 · spec: specs/99-integration-and-cleanup.md Delete dead
  legacy code, update CLAUDE.md/READMEs, run the full verify and an end-to-end
  smoke script against docker compose.

## Waves

- Wave 0: T00 (alone, merge before anything else)
- Wave 1: T01, T02, T03, T04, T05, T06, T07, T08, T09, T10, T11, T12, T13, T14,
  T15, T16, T17 (all parallel, each in
  `../Unlovable-worktrees/001-architecture-revamp-NN`, branched from T00's
  merged commit)
- Wave 2: T99 (after every wave-1 branch is merged)

Merge order inside wave 1 does not matter for compiling: every cross-spec import
goes through a signature that T00 fixed. Runtime end-to-end behaviour is
complete only after all of wave 1 is merged; until then each stub keeps today's
behaviour (see D3).

## File ownership (wave 1)

A path belongs to exactly one task. "Owns" means create, edit, or delete.
Everything not listed is read-only for wave 1. T00 owns every file it touches
until it merges; after that the table below applies.

| Task | Owns                                                                                                                                                                                                                                                                                                                             |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T01  | `packages/durable-job-runtime/src/redis-command-client.ts`, `redis-stream-job-queue.ts`, `redis-stream-job-consumer.ts`, `job-event-stream.ts`, `redis-lock.ts`, their `*.test.ts`, `packages/durable-job-runtime/src/__test-helpers__/**`, `docs/learn/01-*.md`                                                                 |
| T02  | `packages/generated-artifact-xml/src/` every file except `index.ts` and `artifact-xml-types.ts`; `packages/generated-artifact-xml/src/__fixtures__/`; `docs/learn/02-*.md`                                                                                                                                                       |
| T03  | `packages/project-revisions/src/storage/**`, `packages/project-revisions/src/storage-backed-revision-store.ts`, `packages/project-revisions/src/revision-repository.ts`, `packages/project-revisions/src/revision-keys.ts`, `packages/project-revisions/src/revision-manifest.ts`, tests; `docs/learn/03-*.md`                   |
| T04  | `packages/project-revisions/src/search-replace/**`, `packages/project-revisions/src/unified-diff.ts`, tests; `docs/learn/04-*.md`                                                                                                                                                                                                |
| T05  | `apps/code-generation-worker/src/features/llm/` every file except `llm-types.ts`; `docs/learn/05-*.md`                                                                                                                                                                                                                           |
| T06  | `apps/code-generation-worker/src/features/code-generation/` new files `codegen-job-consumer.ts`, `create-job-processor.ts`, `create-job-repository.ts`, `create-prompts.ts`, `starter-app-files.ts`, tests, `__fixtures__/` and `__test-helpers__/`; existing `starter-files.ts` (exports kept); `docs/learn/06-*.md`            |
| T07  | `apps/code-generation-worker/src/features/edits/**`; `docs/learn/07-*.md`                                                                                                                                                                                                                                                        |
| T08  | `apps/code-generation-worker/src/features/preview/` every file except `sandbox-gateway.ts`; `docs/learn/08-*.md`                                                                                                                                                                                                                 |
| T09  | `apps/code-generation-worker/src/features/preview-presence/**`, `apps/code-generation-worker/src/features/code-generation/sandbox-control-server.ts`; `docs/learn/09-*.md`                                                                                                                                                       |
| T10  | `apps/backend/src/modules/projects/controllers/project-read.controller.ts`, `project-events.controller.ts`, `services/project-read.service.ts`, `repositories/project-read.repository.ts`, `apps/backend/src/shared/sse/**`, tests; `docs/learn/10-*.md`                                                                         |
| T11  | `apps/backend/src/modules/projects/controllers/project-turns.controller.ts`, `services/project-turns.service.ts`, `services/project-revert.service.ts`, `repositories/project-turns.repository.ts`, tests; `docs/learn/11-*.md`                                                                                                  |
| T12  | `apps/backend/src/modules/projects/controllers/project-preview.controller.ts`, `services/project-preview.service.ts`, `repositories/project-preview.repository.ts`, tests; `docs/learn/12-*.md`                                                                                                                                  |
| T13  | `apps/backend/src/modules/plans/**`; `docs/learn/13-*.md`                                                                                                                                                                                                                                                                        |
| T14  | `packages/service-integrations/src/env/required-secrets.ts`, `packages/service-integrations/src/plans/stream-token-secrets.ts` (+ its `.test.ts` created by T00), `packages/service-integrations/src/constants/auth.ts`, `apps/backend/src/modules/limits/**`, `apps/backend/src/modules/health/**`, tests; `docs/learn/14-*.md` |
| T15  | `apps/plan-generation-worker/src/features/plans/worker/**`, `apps/plan-generation-worker/src/features/plans/plan-generation-config.ts`, `apps/plan-generation-worker/src/features/plans/prompt-analysis/openrouter-prompt-analysis-model.ts`; `docs/learn/15-*.md`                                                               |
| T16  | `apps/plan-events-gateway/src/**`, `apps/code-generation-events-gateway/src/**`; `docs/learn/16-*.md`                                                                                                                                                                                                                            |
| T17  | `apps/web/features/playground/**`; `docs/learn/17-*.md`                                                                                                                                                                                                                                                                          |

Wave-1 rules that keep worktrees independent:

- No wave-1 spec edits any `package.json`, `bun.lock`, `turbo.json`,
  `.env*.example`, `.claude/**`, `README.md`, drizzle schema or migration file.
  New tunables are named constants (`SCREAMING_SNAKE_CASE` with units) in an
  owned file; env variables come only from spec 00.
- Test-only helpers (fakes for a spec's own repositories, recorded fixtures)
  live inside the spec's owned folders, e.g. `__test-helpers__/` or
  `__fixtures__/` next to the code.
- A function owned by another wave-1 spec is still a stub in your worktree. Take
  it as an injected dependency (constructor parameter with the real function as
  the production default) and use a fake in tests. Never write a test that needs
  another wave-1 spec's real behaviour.
- If spec 00's contracts are missing something you need, do not edit spec 00's
  files: record it under the spec's Open questions with a safe default and tell
  the maintainer, who patches spec 00 before wave 1 starts.

Legacy files that become dead code in wave 1
(`apps/code-generation-worker/src/features/code-generation/{worker,jobs,repository,events,openrouter,artifact-parser,sandbox-preview-runner}.ts`,
`QueueRouter` in `packages/durable-job-runtime/src/index.ts`,
`packages/service-integrations/src/storage/s3-artifact-storage.ts`) are **not**
deleted in wave 1 — another wave-1 worktree may still compile against them. T99
deletes them.

## Coverage

P1 → T00–T17 · P2 → T06, T08, T12, T13 · P3 → T09, T12, T13, T17 · P4 → T02,
T03, T04, T07, T11, T17 · P5 → T02, T03, T06, T07, T10, T11, T13 · P6 → T00,
T01, T03, T05, T06, T08, T09, T10, T11, T12, T13, T14, T15, T16, T99 · P7 → T01,
T02, T05, T06, T08, T13, T14, T15, T16 · P8 → T00, T05, T07 · P9 → T00, T99 ·
P10 → T00, T99 · P11 → T17 · P12 → T00, T99 · P13 → T00 (coding-style.md and
learning notes in every task)

## Build graph

```mermaid
graph LR
  T00 --> T01 & T02 & T03 & T04 & T05 & T06 & T07 & T08 & T09
  T00 --> T10 & T11 & T12 & T13 & T14 & T15 & T16 & T17
  T01 & T02 & T03 & T04 & T05 & T06 & T07 & T08 & T09 --> T99
  T10 & T11 & T12 & T13 & T14 & T15 & T16 & T17 --> T99
```

## How to run it

1. Commit `.claude/` and `docs/features/001-architecture-revamp/` on `main`
   first — worktrees start from committed code, and today `.claude/` is
   untracked.
2. `/feature-worktree 001-architecture-revamp 00` → `/feature-tdd … 00` →
   `/feature-execute … 00` → `/feature-review … 00` → merge to `main`.
3. For each NN in 01–17 (up to 3 at once per `/feature-build`, or more by hand):
   `/feature-worktree 001-architecture-revamp NN` (base = `main` after T00) →
   tdd → execute → review → merge.
4. `/feature-worktree 001-architecture-revamp 99` → tdd → execute → review →
   merge.
