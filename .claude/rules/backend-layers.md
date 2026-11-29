---
paths:
  - 'apps/backend/src/**/*.ts'
---

# Backend rules

- One layer per file: routes wire `validateRequest` + `asyncHandler`,
  controllers translate HTTP, services decide, repositories query. A file whose
  description needs "and" is split.
- Structural validation is a zod schema in `validators/` applied by
  `validateRequest`; business rules are named guard methods in the service that
  throw `ApiError` subclasses.
- Errors: throw the `ApiError` subclass for the status (`NotFoundError`,
  `ConflictError`, …); `errorHandler` in `http/error-handler.ts` maps it. Raw
  drizzle/pg/Redis errors are wrapped before they reach a response.
- Every query on user-owned rows filters by the session `userId`; another user's
  id answers 404, not 403.
- Services take what the flow already holds (the plan row) instead of
  re-fetching by id; lists in one query, never in a loop.
- Env values come from `config/env.ts`; logs via `logGenerationPipelineEvent`
  with ids, never tokens, cookies or full prompts.
