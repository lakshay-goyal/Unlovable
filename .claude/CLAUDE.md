# Unlovable — repo contract

AI app builder: a prompt becomes a plan, an approved plan becomes generated code
previewed in an E2B sandbox. Bun + Turborepo monorepo. Every human and agent
reads this before changing code. A rule lives in exactly one place: here, or in
`.claude/rules/` (loaded by path). If a rule conflicts with the code you need to
write, amend the rule in the same PR.

## Map

- `apps/backend` (:3002) — Express API, Better Auth, Postgres via drizzle,
  pushes jobs to Redis lists, streams codegen events over SSE.
- `apps/planOrchestrator` (:3003) — routes `plans:requests` → `plans:workers`,
  WebSocket `/ws/plans` (HMAC stream token).
- `apps/planGeneration` — worker: BLPOP `plans:workers` → LangGraph validate →
  meaning → Qdrant retrieval + ranking → design.md; OpenRouter LLMs; publishes
  `plans:events`.
- `apps/codegenOrchestrator` (:3004) — routes `codegen:requests` →
  `codegen:workers`, WebSocket `/ws/codegen`.
- `apps/codeGeneration` (:3005) — worker: BLPOP
  `codegen:restore`/`codegen:workers` → OpenRouter stream → Bolt XML parse → S3
  → E2B preview; sandbox control server. Roles (`CODEGENERATION_ROLES`): codegen
  consumer, Preview Manager (`features/preview`), presence keep-alive
  (`features/preview-presence`).
- `apps/web` (Next 16, :3001) · `apps/mobile` (Expo SDK 56; read
  `apps/mobile/AGENTS.md`).
- `unlovable/` — E2B template builder (`template.ts`, `starters/{vite,next}`).
- Packages: `config` (constants, queue names `src/constants/queues.ts`,
  job/event types `src/plans`, Redis client, S3, websocket), `pipeline-runtime`
  (`RedisStreamJobQueue`/`RedisStreamJobConsumer`, job event streams, locks,
  `EventSubscriber`, `SocketRegistry`), `db` (drizzle; projects domain in
  `schema/projects.ts`), `auth`, `types` (every type/interface:
  `src/<workspace>/<same path as the source file>.ts`, imported as
  `@repo/types/<workspace>/<path>`), `validation` (shared zod schemas: job
  payload parsers, LLM output, external responses), `tests` (every test, fixture
  and fake: `src/<workspace>/<same path as the source>`), `artifact-xml`
  (Bolt/snapshot/edits XML), `revisions` (`RevisionStore`, search/replace edit
  engine), `api-client`, `state-management` (zustand), `product-formatters`,
  `ui-web`, `ui-mobile`, `ingestion-data` (Qdrant ingest).
- Plan path: client → backend `POST` plan → `promptPlan` row + RPUSH
  `plans:requests` → planOrchestrator → planGeneration → `plans:events` →
  orchestrator socket → client. Codegen follows the same shape on `codegen:*`.
  Feature 001 moves jobs to Redis Streams `stream:jobs:{plan,codegen,preview}`
  (groups `*-workers`, dead letters `…:dead`) and project events to
  `stream:events:project:{id}` + channel `project:events`; names in `queues.ts`.

## Layers

Backend (`apps/backend/src/modules/<feature>/`), top to bottom, never skipping a
layer:

- `routes/<feature>.routes.ts` —
  `validateRequest(schema, 'body'|'query'|'params')` →
  `asyncHandler(controller.method)`.
- `controllers/<feature>.controller.ts` — read request, call one service method,
  respond through `ResponseWriter`. No business rules, no DB.
- `services/<feature>.service.ts` — decisions, guards, queue pushes, logging.
  Data access in a repository class (`PlanRepository`) with constructor-injected
  `db`; new features put it in `repositories/<feature>.repository.ts`.
- `validators/<feature>.schema.ts` — zod request schemas.
- `errors/api-error.ts` — `ApiError` subclasses; the central `errorHandler` in
  `http/error-handler.ts` maps them to HTTP.

Workers (`apps/<worker>/src/features/<feature>/`): `config.ts` (env + model ids)
→ `runtime.ts`/`worker.ts` (BLPOP loop) → `processor.ts` (one job) → stage
modules → `repository.ts` (drizzle status writes) → `events.ts`
(`publishSafely`). LLM prompts are named constants beside the stage that uses
them; LLM output is parsed with a zod schema.

## Reference examples

- API route: `apps/backend/src/modules/plans/routes/plans.routes.ts` +
  `validators/plans.schema.ts`; register in `server.ts`. Skill:
  `/add-api-endpoint`.
- Service: `modules/plans/services/stream-url.service.ts` (small),
  `code-generation-events.service.ts`.
- DB table + query: `packages/db/src/schema/auth.ts` (`promptPlan`,
  `codeGeneration`); queries in
  `apps/planGeneration/src/features/plans/worker/repository.ts`. Skill:
  `/add-db-table`.
- Pipeline stage / queue worker: durable consumer
  `apps/codeGeneration/src/features/codegen/codegen-job-consumer.ts` +
  `features/jobs/codegen-job-router.ts`; producer `RedisStreamJobQueue` in
  `apps/backend/src/shared/queues/backend-job-queues.ts`;
  `apps/planGeneration/src/features/plans/worker/{plan-job-consumer,plan-job-processor}.ts`,
  LangGraph `query-intelligence/graph.ts`. Skill: `/add-pipeline-stage`.
- LLM prompt:
  `apps/planGeneration/src/features/plans/query-intelligence/validation.ts`,
  `apps/codeGeneration/src/features/codegen/prompts.ts`. Skill:
  `/add-llm-prompt`.
- Web page: `apps/web/app/plan/page.tsx` → `features/plan/utils/fetch-plan.ts` +
  `features/plan/components/*`. Skill: `/add-web-page`.
- Mobile screen: `apps/mobile/src/app/plan.tsx`; large screens
  `src/features/*/…-screen.tsx` re-exported by `app/execution.tsx`. Skill:
  `/add-mobile-screen`.
- Revision store: `packages/revisions` (`RevisionStore`, fake in
  `packages/tests/src/revisions/testing`).
- Shared type: `packages/types/src/index.ts` (+ `projects.ts`), re-exported by
  `packages/api-client/src/index.ts`; job/event types in
  `packages/config/src/plans/index.ts`. A type used by one file goes to
  `packages/types/src/<workspace>/<path of that file>.ts` and is imported with
  `import type`. Only a type built from a runtime value (`typeof x`, a class, a
  zod schema, a drizzle table) stays beside that value.

## Shared code to reuse

`ApiError` subclasses, `ResponseWriter`, `asyncHandler`, `validateRequest`,
`RedisJsonClient` (`@repo/config/redis`), queue/channel constants,
`logPlanProcess(level, 'dot.stage.name', fields)`, stream-token helpers
(`@repo/config/plans`), S3 artifact storage (`@repo/config/storage`),
`EventSubscriber`/`SocketRegistry`,
`RedisStreamJobQueue`/`RedisStreamJobConsumer`/`JobEventStreamWriter`/`RedisLockProvider`
(`@repo/pipeline-runtime`), job payload parsers (`@repo/validation`),
`RevisionStore` (`@repo/revisions`), fakes under
`packages/tests/src/{pipeline-runtime,revisions,codeGeneration}/testing`,
`parseJsonObject` (`query-intelligence/model.ts`), `@repo/product-formatters`,
`@repo/ui-web`, `@repo/ui-mobile`, `@repo/state-management`.

## Deliberate repetition and known debt

- Each Bun service keeps its own `config.ts` reading env; new env vars go there
  (zod-validated for new config), never inline in feature code.
- `PlanRepository` lives inside `plans.service.ts` and `plans.controller.ts` is
  600+ lines: debt. New modules split repository and keep controllers thin; do
  not grow those two files.
- Web calls the backend through `shared/api/backend-api.ts` `fetchBackend`;
  mobile through `@repo/api-client`. Keep each app on its own path.
- All tables sit in `schema/auth.ts`; new domains add `schema/<domain>.ts`
  re-exported from `schema.ts`.
- Known open risks (from `docs/architecture-revamp.html`), being fixed by
  feature 001: BLPOP loses jobs on worker crash, no LLM timeout/`finish_reason`
  check, non-idempotent restore. New queue/LLM code must not repeat them.

## Generated files (never hand-edit)

`packages/db/drizzle/*.sql` and `drizzle/meta/*` (from `bun run db:generate`),
`apps/web/next-env.d.ts`, Next typegen output.

## Tests

- Runner: `bun test` (built in). Every test lives in
  `packages/tests/src/<workspace>/<path of the source file>.test.ts` (e.g.
  `apps/backend/src/modules/x/x.service.ts` →
  `packages/tests/src/backend/modules/x/x.service.test.ts`) and imports the code
  under test by workspace path with extension
  (`backend/src/modules/x/x.service.ts`, `@repo/revisions/src/…`). First
  targets: parsers (Bolt XML `artifact-parser.ts`), zod schemas for
  jobs/events/LLM output, processors with Redis/DB/LLM replaced by fakes,
  backend services.
- LLM calls are never made in unit tests: inject a fake model returning recorded
  output; golden prompt fixtures go in `__fixtures__/` beside the test in
  `packages/tests`.
- Owned tests: `bun test packages/tests/src/<workspace>/…`. All: `bun test` from
  the root. Integration needs `docker compose up -d postgres redis qdrant`; such
  tests skip when the service is unreachable.

## Verify

- **Quick**: `bunx turbo run check-types --filter=<package-name>` and the owned
  tests.
- **Full** (mirrors CI):
  `bunx turbo run lint --filter='!mobile' && bun run format:check && bunx turbo run check-types --filter='!mobile' && bun test && bunx turbo run build --filter='!mobile'`.
  Mobile changes add `bunx turbo run check-types lint --filter=mobile`. Dead
  code: `bunx knip` (report only).
- Report each command as pass / fail (first error) / not run (why). Bun services
  have no lint script, so lint does not cover them; say so.

## Repo checks

`bash .claude/scripts/repo-checks.sh <worktree> <base-sha>` greps added lines
only and must print `OK` for new code.

## Worktree setup

Worktrees sit beside the main checkout, never inside it:
`../Unlovable-worktrees/<slug>-NN` (relative to the main checkout root), so each
is a plain folder you can open in VS Code. Inside it: `bun install`; symlink the
main checkout's root `.env` (services load `--env-file=../../.env`) and any
`apps/*/.env*` present, with absolute symlink targets. Smoke:
`bunx turbo run check-types --filter='!mobile'`.

## Definition of done

- Every added or changed behaviour has a test that fails without the change,
  error paths included.
- Docs the change touches (READMEs, `docs/`) updated in the same PR; generated
  files regenerated, not edited.
- `/feature-review` reports zero blockers and zero majors, or the PR body lists
  what remains.
- The report names every check run with its result and every check not run.
- Safety: no `db:push`, no `terraform apply`, no prod E2B template builds, no
  ECR pushes from an agent.

## Skills

Feature lifecycle: `/feature-build` (orchestrator) → `/feature-init` →
`/feature-explore` → `/feature-workflow` → `/feature-spec` → `/feature-worktree`
→ `/feature-tdd` → `/feature-execute` → `/feature-review`. Feature state lives
in `docs/features/<slug>/`; read `progress.md` and `decisions.md` first.
Scaffolding: `/add-api-endpoint`, `/add-pipeline-stage`, `/add-llm-prompt`,
`/add-db-table`, `/add-web-page`, `/add-mobile-screen`. Meta:
`/skill-generator`. Agents: `code-reviewer`, `review-fixer`, `spec-reviewer`,
`edge-case-finder`.
