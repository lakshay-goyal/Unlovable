---
paths:
  - '**/*.test.ts'
  - '**/*.test.tsx'
---

# Test rules

- Runner is `bun test` (`import { describe, test, expect } from 'bun:test'`).
  Tests live in the `@repo/tests` package, mirroring the source path:
  `apps/<app>/src/<path>/x.service.ts` →
  `packages/tests/src/<app>/<path>/x.service.test.ts`;
  `packages/<pkg>/src/<path>` → `packages/tests/src/<pkg>/<path>`. Import the
  code under test as `<package-name>/src/<path>.ts`; helpers, fakes and
  `__fixtures__` sit beside the tests that use them. Path helpers:
  `packages/tests/src/support/paths.ts`.
- Name tests for the business scenario:
  `test('marks the plan failed when the model output is truncated')`.
- Assert what a caller can observe: returned value, thrown `ApiError` subclass,
  the status row written, the events published in order. Never assert that a
  mock was called.
- Cover every error path, not just the happy path. Replace only real seams
  (repository, Redis client, LLM model, S3, E2B) with small in-test fakes; LLM
  outputs come from fixtures in `__fixtures__/`.
- Deterministic: no real network, no wall-clock sleeps, no real LLM calls;
  inject time.
- A test is never deleted, skipped (`test.skip`) or focused (`test.only`) to
  make a check pass.
