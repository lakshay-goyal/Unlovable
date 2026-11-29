# @repo/types

Shared API contracts, interfaces, dependency types, UI props, and error classes
for all apps and packages. Paths mirror the source workspace, for example:

```ts
import type { PlanRepository } from '@repo/types/backend/modules/plans/repositories/plans.repository';
import { NotFoundError } from '@repo/types/backend/errors/api-error';
```

Service, repository, worker, and parser classes implement application behavior
and stay with that logic. Their dependency contracts and public interfaces live
here. Error classes are defined here and re-exported at their original paths,
preserving `instanceof` checks and existing imports.

Database row types derive from `@repo/db` with type-only imports. This package
never imports app implementations. A few aliases derived from a local runtime
value (auth's inferred session, component variants, or a Redis factory) stay
next to that value. Schema-inferred request types live with their schemas in
`@repo/validation`.

Run `bun run --cwd packages/types check-types` to check the package.
