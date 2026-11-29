---
paths:
  - 'apps/web/**/*.{ts,tsx}'
  - 'apps/mobile/**/*.{ts,tsx}'
  - 'packages/ui-web/**/*.{ts,tsx}'
  - 'packages/ui-mobile/**/*.{ts,tsx}'
  - 'packages/client-state/**/*.ts'
  - 'packages/backend-api-client/**/*.ts'
---

# Frontend rules

- Thin client: presentation and state only; plan/codegen rules stay in the
  backend and workers.
- Web: route files compose; `features/<area>/` owns components and loaders;
  backend calls go through `apps/web/shared/api/backend-api.ts`. Mobile: route
  files re-export `features/<area>/*-screen.tsx`; backend calls go through
  `apps/mobile/src/shared/api/mobile-api.ts`.
- Components never call fetch/axios directly. Types come from
  `@repo/shared-types`; a backend field change updates the type, the client and
  its test in the same PR.
- Primitives come from `@repo/ui-web` / `@repo/ui-mobile`; cross-screen state
  from `@repo/client-state`; formatting from
  `@repo/generation-display-formatters`.
- Every async view renders loading, empty, error and success states.
- Mobile code follows the Expo SDK 56 docs, not older APIs
  (`apps/mobile/AGENTS.md`).
