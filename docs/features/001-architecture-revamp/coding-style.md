# Beginner-friendly coding style — 001-architecture-revamp

Every spec in this feature points here. The reader of the code is a first-year
student building their first real project. If a line would make them stop and
search the internet, rewrite it.

Use the [project-wide naming guide](../../naming-conventions.md) for workspace
names, file names, examples, and documentation expectations.

## 1. Names tell the whole story

- Functions are verb phrases that say what happens, even if long:
  `markTurnAsRunningIfStillQueued`, `loadRevisionFilesFromStorage`,
  `extendSandboxTimeoutForPresentUsers`, `findActivePreviewSessionForProject`.
- Classes are nouns that say what they hold or do: `RedisStreamJobQueue`,
  `PreviewSessionRepository`, `SearchReplaceEditApplier`,
  `OpenRouterLlmStreamClient`.
- Booleans start with `is`, `has`, `should`, `can`: `isSandboxPaused`,
  `hasPackageJsonChanged`.
- Constants are `SCREAMING_SNAKE_CASE` with the unit at the end:
  `PREVIEW_KEEPALIVE_INTERVAL_MS`, `JOB_MAX_ATTEMPTS`.
- No abbreviations except well-known ones (`id`, `url`, `db`, `llm`, `sse`,
  `http`, `json`, `xml`). Write `revision`, not `rev`; `configuration`, not
  `cfg`; `request`, not `req` (Express handler parameters keep the existing
  `request`/`response` names).

## 2. Small pieces

- One function does one thing. Aim for 40 lines or fewer; split when you need
  the word "and" to describe it.
- One file does one job. Aim for 250 lines or fewer. Start every file with a
  short header comment: what this file does, why it exists, who calls it.
- Nesting depth of at most two `if`/`for` levels. Use early `return` /
  `continue` instead of `else` chains.
- Multi-step functions number their steps in comments:
  `// Step 1: lock the project so only one worker touches its sandbox.`

## 3. Plain TypeScript

- `async`/`await` with `try`/`catch`. No `.then()` chains.
- `for (const item of items)` loops instead of clever `reduce`. `map`/`filter`
  are fine for one simple transformation.
- At most one generic type parameter per function/class, and only when it
  removes real duplication (the job queue payload is the main case). No
  conditional types, no mapped types, no decorators, no `Proxy`, no
  metaprogramming.
- No nested ternaries. One ternary per expression at most.
- Every exported function has explicit parameter and return types.
- Prefer a small object parameter (`{ projectId, revisionId }`) when a function
  takes more than two arguments.
- `Promise.all` only when running things at the same time is the point; add a
  comment saying why.

## 4. Validation stays simple

- `zod` only at boundaries: HTTP request bodies/params (backend validators), job
  payloads read from Redis, and LLM output. Use plain `z.object` / `z.string` /
  `z.enum` / `z.number`. No `.transform`, `.superRefine`, `.pipe` or recursive
  schemas.
- Business rules are named guard functions that throw a named error:
  `assertProjectHasHeadRevision(project)`.

## 5. Errors say what happened in a sentence

- Named error classes: `NotImplementedYetError`, `PermanentJobFailure`,
  `RevisionConflictError`, `SearchBlockNotFoundError`.
- Messages are full sentences a user could read:
  `'The project already has a change in progress. Wait for it to finish.'`
- Never swallow an error silently. If you catch and continue, log it with
  `logGenerationPipelineEvent('warn', ...)` and say why it is safe to continue.

## 6. Dependencies are injected, so tests stay easy

- Classes take their collaborators in the constructor (`database`,
  `redisClient`, `sandboxGateway`, `llmStreamClient`, `clock`).
- A module may export one ready-made instance
  (`export const previewSessionRepository = new PreviewSessionRepository(db)`)
  for production wiring.
- Time comes from a `clock` (`{ now(): Date }`) so tests do not sleep.

## 7. Logging

- `logGenerationPipelineEvent(level, 'service.area.event_name', { ids... })` —
  ids and counts only. Never tokens, cookies, full prompts, or generated code
  bodies.

## 8. Tests read like stories

- File sits beside the code: `x.ts` → `x.test.ts`. Runner: `bun test`.
- Test names are business sentences:
  `test('pauses nothing while the user is still sending heartbeats')`.
- Body has three commented parts: `// Arrange`, `// Act`, `// Assert`.
- Use the in-memory fakes from spec 00 (`packages/*/src/testing/`,
  `apps/*/src/testing/`). Never call real Redis, Postgres, S3, OpenRouter or E2B
  in unit tests. Integration tests skip themselves when the service is
  unreachable.

## 9. What we deliberately do NOT add

- No JSX/React in backend specs. No new UI components outside the optional
  spec 17.
- No new libraries beyond the ones spec 00 adds (`diff`, `zod` in new packages).
  No BullMQ, no ORMs besides drizzle, no DI containers, no event-emitter
  frameworks.
- No feature flags, plugin systems or configuration DSLs beyond the env values
  listed in spec 00.
- No premature optimisation (caches, worker pools, batching) unless the spec
  names it.

## 10. Every spec ships a learning note

`docs/learn/NN-<topic>.md`, 80–200 lines, for a beginner:

1. The problem in one paragraph (what broke before).
2. A small ASCII picture of the flow.
3. The files in reading order, one line each.
4. A walk-through of one request or job, step by step.
5. How to try it locally (commands).
6. A glossary of new words (e.g. "consumer group", "idempotent", "lease").
