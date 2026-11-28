# @repo/types

Every `type` and `interface` in the monorepo.

- `src/index.ts`, `src/projects.ts`: shared API contracts (re-exported by
  `@repo/api-client`).
- `src/<workspace>/<path>.ts`: the types that belong to one source file, at the
  same path as that file. `apps/backend/src/modules/plans/services/x.service.ts`
  imports its types with
  `import type { ... } from '@repo/types/backend/modules/plans/services/x.service'`.

Logic files hold no type declarations, with one exception: a type built from a
runtime value (`typeof someConst`, a class, a zod schema, a drizzle table, the
backend's zod 3 `ValidatedRequest`) stays beside that value, because moving it
here would make this package import runtime code from the apps.

Types inferred from zod schemas live with the schema in `@repo/validation`.
