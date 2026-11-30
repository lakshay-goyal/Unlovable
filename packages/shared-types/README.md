# Shared types

`@repo/shared-types` — Shared application contracts, dependency interfaces,
component props, and error classes mirrored by owning workspace.

## Where to start

| Path               | Responsibility                                                           |
| ------------------ | ------------------------------------------------------------------------ |
| `src/index.ts`     | Public exports for common, plan, generation, and project contracts.      |
| `src/projects.ts`  | Project, revision, turn, preview, and project-stream contracts.          |
| `src/<workspace>/` | Types and errors for the matching implementation path in that workspace. |

Follow the [code organization rules](../../README.md#code-organization) when
adding folders, files, functions, or classes.

## Setup and further details

Shared API contracts, interfaces, dependency types, UI props, and error classes
for all apps and packages. Paths mirror the source workspace, for example:

```ts
import type { PlanRepository } from '@repo/shared-types/backend/modules/plans/repositories/plans.repository';
import { NotFoundError } from '@repo/shared-types/backend/errors/api-error';
```

Service, repository, worker, and parser classes implement application behavior
and stay with that logic. Their dependency contracts and public interfaces live
here. Error classes are defined here and re-exported at their original paths,
preserving `instanceof` checks and existing imports.

Database row types derive from `@repo/database` with type-only imports. This
package never imports app implementations. A few aliases derived from a local
runtime value (auth's inferred session, component variants, or a Redis factory)
stay next to that value. Schema-inferred request types live with their schemas
in `@repo/validation-schemas`.

Run `bun run --cwd packages/shared-types check-types` to check the package.

## Internal layout

The root `src/index.ts` is an export list. Shared domain contracts live in
`src/common/`, `src/plans/`, and `src/code-generation/`; workspace-specific
contracts still mirror their implementations. Each error class has its own file.
