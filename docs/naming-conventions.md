# Naming and documenting the project

A name should tell a reader what the code works on and what responsibility it
has. Prefer a longer, specific name when it removes a guess. Read the name at
its call site: `indexComponentLibraryDocuments()` explains more than
`runIngestion()`, and `RedisJsonEventSubscriber` explains which events and
transport the class handles.

## Workspaces and folders

Use lowercase kebab-case for workspace and feature folders. A workspace's
`package.json` name matches its directory: `packages/project-revisions` is
`@repo/project-revisions`; `apps/plan-generation-worker` is
`plan-generation-worker`. Shared ESLint, TypeScript, and Tailwind configuration
packages keep their established tool names.

Name a workspace for its responsibility and, where useful, its execution role:

- `plan-generation-worker` consumes jobs that turn prompts into design plans.
- `code-generation-worker` creates and edits applications and manages previews.
- `plan-events-gateway` and `code-generation-events-gateway` deliver worker
  events to authenticated WebSocket clients and run queue maintenance. The
  backend enqueues durable jobs directly; the gateways do not dispatch them.
- `component-library-indexer` turns the markdown corpus into searchable Qdrant
  collections used by planning.
- `durable-job-runtime` implements reusable queues, retries, leases, locks,
  event history, and event delivery.
- `service-integrations` owns shared service defaults and adapters for Redis,
  generation tokens/logging, and S3 artifacts.
- `sandbox-templates` builds the E2B environments that run generated projects.

The [root workspace directory](../README.md#project-navigation-and-naming) links
every package and application README. Each README explains its use case, entry
points, and important subfolders. Package manifests also have a purpose
description, so workspace tooling displays the same explanation.

Within an application, group code by the feature it implements. Inside a
feature, name folders for a specific workflow, such as `prompt-analysis`,
`design-plan-generation`, `preview-presence`, or `search-replace`. `services`,
`repositories`, `controllers`, and `routes` describe established backend layers
and are useful within a named feature.

## Files

Use kebab-case and describe the subject plus responsibility:

| Instead of               | Use                                     | What the reader learns                                      |
| ------------------------ | --------------------------------------- | ----------------------------------------------------------- |
| `meaning.ts`             | `plan-prompt-meaning-extractor.ts`      | Extracts structured intent from a planning prompt.          |
| `model.ts`               | `openrouter-prompt-analysis-model.ts`   | Configures the model used for prompt analysis.              |
| `ranking.ts`             | `component-relevance-ranking.ts`        | Ranks retrieved component examples.                         |
| `impact.ts`              | `component-structural-impact.ts`        | Weights how much a component contributes to page structure. |
| `gemini-embeddings.ts`   | `openrouter-text-embeddings.ts`         | Calls the embedding endpoint; the model is configurable.    |
| `sentence-chunker.ts`    | `markdown-document-chunker.ts`          | Chunks markdown prose and fenced code.                      |
| `server.ts` in a gateway | `generation-events-websocket-server.ts` | Hosts the authenticated event WebSocket endpoint.           |
| `legacy-list-drain.ts`   | `migrate-legacy-queued-jobs.ts`         | Transfers old list jobs to durable queues.                  |
| `stale-plan-reaper.ts`   | `stale-plan-recovery.ts`                | Recovers jobs left behind by interrupted workers.           |

Keep established role suffixes: `project-turns.service.ts`,
`project-turns.repository.ts`, `plans.routes.ts`, `use-preview-presence.ts`.
Existing names such as `preview-session-repository.ts` and
`openrouter-llm-stream-client.ts` already identify their job and need no extra
words.

Framework and tool entry points keep their required or conventional names:
`index.ts`, `page.tsx`, `layout.tsx`, `route.ts`, `_layout.tsx`, `package.json`,
`tsconfig.json`, `next.config.ts`, and `eslint.config.mjs`. An `index.ts` should
present a module's public exports; substantial implementations should have a
named source file. UI primitives such as `button.tsx` also describe their
purpose adequately in a component library.

Tests and shared contracts mirror their implementation's workspace and path:

```text
apps/plan-generation-worker/src/features/plans/prompt-analysis/openrouter-prompt-analysis-model.ts
packages/shared-types/src/plan-generation-worker/features/plans/prompt-analysis/openrouter-prompt-analysis-model.ts
packages/tests/src/plan-generation-worker/features/plans/prompt-analysis/openrouter-prompt-analysis-model.test.ts
```

## Functions, classes, and values

Functions use camelCase verb phrases: action, subject, and any distinction that
matters at the call site. Useful verbs include `load`, `parse`, `validate`,
`create`, `build`, `publish`, `enqueue`, `commit`, `stop`, and `recover`.

| Previous name         | Current name                                  | Use case                                                                    |
| --------------------- | --------------------------------------------- | --------------------------------------------------------------------------- |
| `runIngestion`        | `indexComponentLibraryDocuments`              | Runs corpus loading, chunking, embedding, and Qdrant indexing.              |
| `loadDataDocuments`   | `loadComponentLibraryMarkdownDocuments`       | Reads the indexed component corpus.                                         |
| `chunkDocument`       | `splitMarkdownDocumentIntoChunks`             | Splits one source document into embeddable chunks.                          |
| `embedTexts`          | `createTextEmbeddings`                        | Converts ordered input texts into vectors.                                  |
| `storeEmbeddedChunks` | `upsertEmbeddedChunksIntoQdrant`              | Persists vectors and searchable metadata.                                   |
| `redisJsonClient`     | `createRedisJsonClient`                       | Constructs a Redis JSON client.                                             |
| `logPlanProcess`      | `logGenerationPipelineEvent`                  | Writes structured logs used across planning, code generation, and previews. |
| `isActiveStatus`      | `isGenerationInProgress`                      | Tests for queued, assigned, or running generation.                          |
| `isPreviewTerminal`   | `isPreviewPreparationFinished`                | Includes ready, failed, unsupported, and stopped previews.                  |
| `rankComponents`      | `rankComponentCandidatesByRelevanceAndImpact` | Combines similarity and structural importance.                              |

Classes and interfaces use PascalCase noun phrases. Identify the resource,
responsibility, and relevant implementation: `PostgresRevisionRepository`,
`RedisStreamJobConsumer`, `JobEventWebSocketRegistry`,
`RedisJsonEventSubscriber`, `OpenRouterChatModelWithRequestTimeout`. An instance
uses the same vocabulary: `planWorkerEventSubscriber` and
`codeGenerationJobEventWebSocketRegistry` identify the pipeline they serve.

Booleans begin with `is`, `has`, `can`, or `should`. Constants use
`SCREAMING_SNAKE_CASE`, with units when relevant: `PREVIEW_LOCK_TTL_MS`. React
components use PascalCase; hooks begin with `use`.

Prefer `configuration`, `repository`, `revision`, `request`, and
`codeGeneration` in new descriptive names. Familiar technical terms (`API`,
`HTTP`, `JSON`, `XML`, `Redis`, `S3`, `LLM`, `SSE`, `id`, `url`) are acceptable
when they clarify the integration. Simple local names such as `index`, `line`,
or `socket` are useful inside a narrow function. Names should express meaning
without repeating the entire enclosing feature path.

## Documentation that adds meaning

Every workspace README describes its responsibility, when to use it, and key
entry points. Update the README and manifest description when that
responsibility changes.

Add a short module comment for workflow or integration code: explain what it
does, who calls it, and why it exists. Add JSDoc to exported functions and
classes when the name cannot express a meaningful contract. Describe inputs,
results, side effects, failure behavior, and important edge cases. A comment
that simply repeats a name adds little value.

For example:

```ts
/**
 * Index component markdown for retrieval by the plan worker.
 * Stable chunk IDs make repeated runs update existing Qdrant points.
 * With recreate enabled, existing collections are dropped before writing.
 */
export async function indexComponentLibraryDocuments(
  options: IngestOptions = {}
): Promise<IngestionStats> {
  // Load documents, split into chunks, embed, and upsert.
}
```

## Workspace migration reference

| Previous path/package suffix                        | Current path/package suffix                                              |
| --------------------------------------------------- | ------------------------------------------------------------------------ |
| `apps/planGeneration` / `plangeneration`            | `apps/plan-generation-worker` / `plan-generation-worker`                 |
| `apps/codeGeneration` / `codegeneration`            | `apps/code-generation-worker` / `code-generation-worker`                 |
| `apps/planOrchestrator` / `plan-orchestrator`       | `apps/plan-events-gateway` / `plan-events-gateway`                       |
| `apps/codegenOrchestrator` / `codegen-orchestrator` | `apps/code-generation-events-gateway` / `code-generation-events-gateway` |
| `api-client`                                        | `backend-api-client`                                                     |
| `artifact-xml`                                      | `generated-artifact-xml`                                                 |
| `config`                                            | `service-integrations`                                                   |
| `db`                                                | `database`                                                               |
| `ingestion-data`                                    | `component-library-indexer`                                              |
| `pipeline-runtime`                                  | `durable-job-runtime`                                                    |
| `product-formatters`                                | `generation-display-formatters`                                          |
| `revisions`                                         | `project-revisions`                                                      |
| `state-management`                                  | `client-state`                                                           |
| `types`                                             | `shared-types`                                                           |
| `validation`                                        | `validation-schemas`                                                     |
| `unlovable/` template directory                     | `sandbox-templates/`                                                     |

Package rows refer to both `packages/<suffix>` and `@repo/<suffix>`. Tests and
shared-type subfolders use the new workspace names as well. Run `bun install`
after switching to this layout to refresh workspace links.

Deployment identifiers have their own compatibility contract: existing Docker
Compose service names, environment variables and `.env.<Service>` filenames,
Redis keys, database tables and migration filenames, S3 keys, E2B template
aliases, API routes, event payloads, and log scopes retain their existing
values. For example, Compose's `plan-orchestrator` runs the
`plan-events-gateway` workspace. These identifiers are not workspace import
paths. Historical `docs/features/**/tests/*.sha` records retain the original
paths they were captured against.

When renaming code, update its callers, exports, dependency declarations,
mirrored contracts and tests, build/launch paths, and documentation together.
Regenerate the lockfile with Bun, then run lint, formatting, type checks, tests,
and builds to catch stale references.
