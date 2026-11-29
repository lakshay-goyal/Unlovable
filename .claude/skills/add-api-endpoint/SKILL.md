---
name: add-api-endpoint
description:
  'Add one REST endpoint to apps/backend with every layer: zod validator, route,
  thin controller, service, repository, typed ApiError, shared type, client
  method, test. Use for /add-api-endpoint <METHOD /path — purpose> or when asked
  to add a backend route.'
argument-hint: '<METHOD /path — what it does>'
---

# add-api-endpoint

**You are the backend engineer adding one endpoint the way the plans module
does, minus its debt: the controller stays thin and the repository lives in its
own file.**

1. **Pin the contract.** Method, path, auth (Better Auth session via
   `utils/auth-session.ts` or public), request, success data, each failure as an
   `ApiError` subclass with its status. Read the caller first:
   `apps/web/shared/api/backend-api.ts` and/or `packages/backend-api-client`.
2. **Types.** Request/response types in `packages/shared-types/src/index.ts`,
   re-exported from `packages/backend-api-client/src/index.ts`. Queue job or
   event payloads go in `packages/service-integrations/src/plans/index.ts`
   instead.
3. **Validator** `modules/<feature>/validators/<feature>.schema.ts` (zod, the v3
   API already used in `plans.schema.ts`).
4. **Repository → service → controller → route:**
   - `repositories/<feature>.repository.ts` — class with
     `constructor(private readonly database = db)`, drizzle queries only, every
     query scoped by `userId` when rows are user-owned.
   - `services/<feature>.service.ts` — decisions and named guard methods; throws
     `NotFoundError`/`ConflictError`/… from `errors/api-error.ts` (add a
     subclass there for a new status); queue pushes via the existing queue
     service; logs with `logGenerationPipelineEvent`.
   - `controllers/<feature>.controller.ts` — read input, call one service
     method, `ResponseWriter` success. Add to an existing controller only if it
     stays under ~200 lines; `plans.controller.ts` does not grow.
   - `routes/<feature>.routes.ts` —
     `validateRequest(schema, 'body'|'query'|'params')` → `asyncHandler(...)`; a
     new router is mounted in `server.ts` before `errorHandler`.
5. **Client.** Add the method where the consumer lives: `BackendApiClient`
   (mobile) and/or `fetchBackend` usage in `apps/web/features/<area>/utils/`.
6. **Test**
   `packages/tests/src/backend/modules/<feature>/services/<feature>.service.test.ts`
   with `bun test`: happy path and one test per error class, repository replaced
   through the constructor. Run § Verify quick for `backend`,
   `@repo/shared-types`, `@repo/backend-api-client`. Update
   `apps/web/app/api/openapi` if it documents routes.

Reply with files changed, the contract, and verify results.
