# @repo/tests

Every test in the monorepo, plus the fixtures, helpers and fakes they use.

Layout mirrors the source tree, one folder per workspace:

| Source                               | Test                                            |
| ------------------------------------ | ----------------------------------------------- |
| `apps/backend/src/<path>/x.ts`       | `packages/tests/src/backend/<path>/x.test.ts`   |
| `apps/web/<path>/x.ts`               | `packages/tests/src/web/<path>/x.test.ts`       |
| `packages/revisions/src/<path>/x.ts` | `packages/tests/src/revisions/<path>/x.test.ts` |

Tests import the code under test by workspace path with its extension, for
example `import { X } from 'backend/src/modules/plans/services/x.service.ts'` or
`'@repo/revisions/src/search-replace/exact-matcher.ts'`. Packages with an
`exports` map expose `./src/*` for this.

Fakes that used to be published as `@repo/pipeline-runtime/testing`,
`@repo/revisions/testing` and `apps/codeGeneration/src/testing` live in
`src/pipeline-runtime/testing`, `src/revisions/testing` and
`src/codeGeneration/testing`. `src/support/paths.ts` gives the repository and
workspace roots for tests that read files on disk.

- Run the complete suite: `bun run test` from the root, or
  `bun test packages/tests/src/<workspace>/...`.
- Types: `bunx turbo run check-types --filter=@repo/tests` (two programs:
  `tsconfig.json` for Bun services and packages, `tsconfig.web.json` for the
  Next app with its `@/` alias).

The suite includes unit, integration, property, review, and regression tests.
`src/architecture/package-boundaries.test.ts` checks test placement, schema
ownership, and shared-package independence from app implementations. Integration
tests retain their existing local-service requirements and optional S3
configuration.
