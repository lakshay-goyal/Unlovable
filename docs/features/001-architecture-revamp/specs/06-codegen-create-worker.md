# Spec 06 — Create-generation worker on the durable queue

Feature: 001-architecture-revamp · Task: T06 · Tier: deep · P: P2,P5,P6,P7 ·
Depends: T00

## Problem

The code generation worker pulls jobs with a destructive `BLPOP` and handles one
job at a time
(`apps/code-generation-worker/src/features/code-generation/worker.ts:32-123`); a
crash or deploy mid-job loses the job and leaves the row `running` forever.
`processJob` (`jobs.ts:158-272`) stores the whole codebase three times in
Postgres plus once in S3 (`repository.ts:44-70`) **before** the preview runs
(`jobs.ts:238`), and the preview's repair loop later changes files only inside
the sandbox (`sandbox-preview-runner.ts:607`), so stored code and running code
drift apart. Status writes are unconditional (`repository.ts:26-83`), so a late
write can move a `completed` row back to `failed`. Generation and sandbox work
are glued together in one serial job, so restores starve behind long
generations.

When this task is done, `codegen.create` jobs are consumed from
`stream:jobs:codegen` by a consumer group with retries and a dead-letter stream
(spec 01 runtime). The create processor streams the model reply through the
reliable LLM client (spec 05), builds the **full app** (starter files +
generated files), commits it as revision 1 of the project (spec 03), never
writes code into Postgres, moves the turn and the legacy `code_generation` row
forward with conditional updates, publishes both project events and the legacy
events the web playground still reads, and hands all sandbox work to the preview
manager (spec 08) through `preview.ensure` jobs — first a "warm" job so the
sandbox boots while the model writes, then an "apply revision" job.

## Requirements

- **R1** (P6) When the codeGeneration app starts with the `codegen` role, the
  codegen job consumer shall consume `stream:jobs:codegen` with group
  `codegen-workers`, the configured concurrency, attempts, retry delays, lease
  and reclaim settings, parse payloads with `parseCodegenJobPayload`, and route
  each job through `routeCodegenJobToProcessor`; the legacy BLPOP `startWorker`
  shall no longer be started.
- **R2** (P6) When the app receives SIGTERM, `stopCodegenJobConsumer` shall stop
  the consumer so in-flight jobs finish or stay pending for reclaim.
- **R3** (P6) When a codegen job is dead-lettered with a readable envelope, the
  consumer shall mark its turn `failed` with reason `dead_letter`, mark the
  linked `code_generation` row `failed` when the job is `codegen.create`, and
  publish project `turn_failed` plus legacy `error`; when the envelope is
  unreadable it shall only log `codegen.consumer.dead_letter.unreadable`.
- **R4** (P6) When a `codegen.create` job arrives for a turn that is already
  `completed`, `failed` or `cancelled`, the create processor shall log
  `codegen.create.replay_skipped` and finish without calling the model, writing
  rows or publishing events.
- **R5** (P6) If the turn of a `codegen.create` job does not exist, then the
  create processor shall throw `PermanentJobFailure` so the job is dead-lettered
  without retries.
- **R6** (P2) When a create job starts, the create processor shall mark the
  `code_generation` row `running` only if it is `queued`, `assigned` or
  `running`, publish legacy `claimed` and project `turn_started`, and, for a
  stack with a preview template, enqueue a warm `preview.ensure` job
  (`revisionId: null`, reason `warm_for_create`) so the sandbox boots while the
  model writes.
- **R7** (P2) If the tech stack has no preview template, then the create
  processor shall mark the row's sandbox status `unsupported`, publish legacy
  `sandbox_status` with status `unsupported` and the message
  `Preview is only available for React and Next.js projects.`, and enqueue no
  preview job.
- **R8** (P7) While the model streams, the create processor shall publish each
  text delta as a legacy `xml_chunk` event with an increasing `chunkIndex` and
  publish one legacy `artifact_metadata` event as soon as the artifact title is
  known.
- **R9** (P7) If the parsed reply contains no file, then the create processor
  shall fail the turn with reason `no_changes` and the message
  `The model finished without writing any files.`
- **R10** (P2) When the reply has files, the create processor shall build the
  full app by starting from the starter files, overriding them with the
  generated files, merging `package.json` dependencies, restoring starter
  infrastructure files, and dropping (with a `stage_log` warning) every
  generated path that `sanitizeGeneratedFilePath` rejects.
- **R11** (P5) When the full app is built, the create processor shall commit it
  as a revision with `source: 'create'` and `parentRevisionId: null`, save a
  turn transcript XML (a failure to save it is logged, not fatal), mark the turn
  `completed` with the revision id, title and transcript key, and mark the
  `code_generation` row `completed` without writing `artifact_xml`, `files` or
  `actions`.
- **R12** (P5) After the revision is committed, the create processor shall
  publish project `revision_committed` and `turn_completed`, legacy `completed`
  with the generated file count and action count, and enqueue `preview.ensure`
  with the new revision id, reason `revision_committed` and `triggeredByTurnId`
  set to the turn.
- **R13** (P7) If the model call fails, then the create processor shall fail the
  turn with `llm_timeout` (idle or total timeout), `llm_truncated` (truncated)
  or `llm_provider_error` (every other reason), mark the `code_generation` row
  `failed`, publish `turn_failed` and legacy `error`, and not rethrow.
- **R14** (P6) If the revision commit fails with `RevisionConflictError`, then
  the create processor shall fail the turn with reason `conflict` the same way;
  any other unexpected error (database or Redis down) shall be rethrown so the
  queue retries the job.
- **R15** (P6) If enqueueing a preview job fails, then the create processor
  shall log `codegen.create.preview_enqueue_failed` and continue, because the
  next heartbeat or page open re-ensures the preview (decisions D7).

## Decisions

- The processor is a class with injected collaborators plus a tiny exported
  `processCreateJob` that builds it from production wiring — coding-style § 6;
  lets tests run with spec 00 fakes while specs 01–05 are still stubs.
- `parseBoltArtifactXml` and `IncrementalBoltArtifactParser` (spec 02),
  `createRevisionStoreFromEnvironment` (spec 03),
  `createOpenRouterLlmStreamClient` (spec 05) and `RedisStreamJobConsumer` /
  `RedisStreamJobQueue` (spec 01) are injected; tests use fixture-aware fakes —
  workflow "Wave-1 rules".
- The revision holds the full app, not just generated files — decisions D5. The
  merge rules are exactly today's (`sandbox-preview-runner.ts:188-200` package
  merge, `:164-186` infrastructure restore, `starter-files.ts:51-73` path
  safety), moved before the commit so the stored code equals what the sandbox
  runs.
- No code in Postgres: `code_generation.artifact_xml/files/actions` stay `NULL`
  for new generations; the legacy `GET /api/code-generations/:id` rebuilds the
  XML from HEAD (spec 13) — architecture doc "Codebase stored three times".
- Failures after streaming started are permanent (no queue retry): re-running
  would stream a second, different reply into the same browser view. Only
  infrastructure errors are rethrown — rules `workers-pipeline.md` "every job
  ends in a final status".
- Ordering is "commit revision → mark turn completed → publish → enqueue
  preview". A crash between commit and turn update re-delivers the job; the turn
  is still `running`, the model runs again, and `commitRevision` returns the
  first revision (`wasAlreadyCommitted: true`) because the commit is idempotent
  on `turnId` (spec 00 § G). The second model reply is discarded.
- The legacy `jobId` in every legacy event is the envelope `jobId`
  (`= turn.job_id = code_generation.job_id`, set by spec 13); `workerId` is
  `context.workerName`.
- `actionsCount` in legacy `completed` = files + shell commands from the parsed
  artifact (same meaning as `jobs.ts:268-269`).

## Contracts

Shared shapes come from spec 00: `CodegenCreateJobPayload`, `JobEnvelope`,
`JobHandlerContext`, `PermanentJobFailure`, `TurnRepository`, `RevisionStore`,
`LlmStreamClient`, `LlmCallFailedError`, `ProjectStreamEvent`,
`CodeGenerationStreamEvent`, `createWorkerEventPublisher`, key builders and
constants. This spec adds:

```ts
// features/codegen/create-job-repository.ts
export interface CreateJobRepository {
  markCodeGenerationAsRunning(input: {
    codeGenerationId: string;
    workerName: string;
  }): Promise<boolean>;
  markCodeGenerationAsCompleted(codeGenerationId: string): Promise<boolean>;
  markCodeGenerationAsFailed(input: {
    codeGenerationId: string;
    message: string;
  }): Promise<boolean>;
  markCodeGenerationSandboxAsUnsupported(input: {
    codeGenerationId: string;
    message: string;
  }): Promise<void>;
}
export class PostgresCreateJobRepository implements CreateJobRepository {
  constructor(database = db);
}
export const createJobRepository: CreateJobRepository =
  new PostgresCreateJobRepository();
```

SQL each method runs (drizzle), `true` = one row moved:

```ts
const STATUSES_THAT_CAN_START_OR_FINISH = ['queued', 'assigned', 'running'];
// markCodeGenerationAsRunning
database
  .update(codeGeneration)
  .set({
    status: 'running',
    workerId: workerName,
    startedAt: new Date(),
    updatedAt: new Date(),
  })
  .where(
    and(
      eq(codeGeneration.id, codeGenerationId),
      inArray(codeGeneration.status, STATUSES_THAT_CAN_START_OR_FINISH)
    )
  )
  .returning({ id: codeGeneration.id });
// markCodeGenerationAsCompleted — status 'completed', errorMessage null, completedAt, updatedAt; same WHERE
// markCodeGenerationAsFailed   — status 'failed', errorMessage message, completedAt, updatedAt; same WHERE
// markCodeGenerationSandboxAsUnsupported — sandboxStatus 'unsupported', sandboxErrorMessage message, updatedAt; WHERE id only
```

```ts
// features/codegen/starter-app-files.ts
export type StarterAppBuildResult = {
  files: RevisionFile[];
  droppedUnsafePaths: string[];
  starterFileCount: number;
};
export async function buildFullAppFilesFromStarterAndGeneratedFiles(input: {
  techStack: TechStack;
  generatedFiles: { path: string; content: string }[];
}): Promise<StarterAppBuildResult>;
```

Algorithm: (1) `template = getCodegenPreviewTemplate(techStack)`;
`starterFiles = template ? await getStarterFiles(template) : []`. (2)
`filesByPath = new Map(starter path → content)`. (3) For each generated file:
`safePath = sanitizeGeneratedFilePath(path)`; `null` → push to
`droppedUnsafePaths`, continue; if `safePath === 'package.json'` and the starter
has `package.json` → content =
`mergePackageJsonDependencies(generated, starterPackage).content`;
`filesByPath.set(safePath, content)`. (4) For each starter file with
`isStarterInfrastructureFile(file)` → `filesByPath.set(file.path, file.content)`
(starter wins). (5) Return files sorted by path (`localeCompare`).

```ts
// features/codegen/create-prompts.ts
export const CREATE_PROMPT_VERSION = 'create@1';
export const CREATE_CONTINUATION_BOUNDARY_TAG = '</boltAction>';
export function buildCreateGenerationSystemPrompt(techStack: TechStack): string;
export function buildCreateGenerationMessages(
  payload: CodegenCreateJobPayload
): LlmChatMessage[];
```

Text: copy `baseCodeGenerationSystemPrompt`, `reactCodeGenerationSystemPrompt`,
`nextCodeGenerationSystemPrompt` from `prompts.ts:12-41` verbatim as named
constants `BASE_CREATE_SYSTEM_PROMPT`, `REACT_CREATE_SYSTEM_PROMPT`,
`NEXT_CREATE_SYSTEM_PROMPT`, and append to the base prompt the sentence:
`If a file's content contains the text ]]> write it as ]]]]><![CDATA[> so the CDATA section does not end early.`
The user message is the same JSON object as `prompts.ts:63-71` built from the
payload (`userQuery`, `techStack`, `mode`, `queryMeaning`, `approvedPlan`,
`requiredOutput`).

```ts
// features/codegen/create-job-processor.ts
export type CreateGenerationJobProcessorDependencies = {
  turnRepository: TurnRepository;
  createJobRepository: CreateJobRepository;
  llmStreamClient: LlmStreamClient;
  revisionStore: RevisionStore;
  previewJobQueue: JobQueueProducer<PreviewJobPayload>;
  eventPublisher: ReturnType<typeof createWorkerEventPublisher>;
  parseArtifact: (xml: string) => ParsedBoltArtifact;
  createIncrementalParser: (handlers: IncrementalBoltParserHandlers) => {
    pushChunk(text: string): Promise<void>;
  };
  serializeTranscript: (input: TurnTranscriptXmlInput) => string;
  buildFullAppFiles: typeof buildFullAppFilesFromStarterAndGeneratedFiles;
  configuration: Pick<
    ServiceConfiguration,
    'codegenModel' | 'fallbackModel' | 'codegenTemperature'
  >;
  clock: Clock;
};
export class CreateGenerationJobProcessor {
  constructor(dependencies: CreateGenerationJobProcessorDependencies);
  processCreateJob(
    payload: CodegenCreateJobPayload,
    context: JobHandlerContext
  ): Promise<void>;
}
export async function processCreateJob(
  payload: CodegenCreateJobPayload,
  context: JobHandlerContext
): Promise<void>; // replaces the spec 00 stub
export function mapCreateJobErrorToTurnFailure(
  error: unknown
): { reason: TurnFailureReason; message: string } | null; // null = rethrow
```

```ts
// features/codegen/codegen-job-consumer.ts
export function buildCodegenJobConsumerOptions(
  dependencies?: Partial<CodegenDeadLetterDependencies>
): JobConsumerOptions<CodegenJobPayload>;
export type CodegenDeadLetterDependencies = {
  turnRepository: TurnRepository;
  createJobRepository: CreateJobRepository;
  eventPublisher: ReturnType<typeof createWorkerEventPublisher>;
  clock: Clock;
};
export async function markDeadLetteredCodegenJobAsFailed(
  input: {
    envelope: JobEnvelope<CodegenJobPayload> | null;
    rawEntry: string;
    errorMessage: string;
  },
  dependencies: CodegenDeadLetterDependencies
): Promise<void>;
export type CodegenJobConsumerHandle = {
  start(): Promise<void>;
  stop(): Promise<void>;
};
export async function startCodegenJobConsumer(
  createConsumer?: (
    options: JobConsumerOptions<CodegenJobPayload>
  ) => CodegenJobConsumerHandle // default: (options) => new RedisStreamJobConsumer(options)
): Promise<void>; // replaces the spec 00 stub
export async function stopCodegenJobConsumer(): Promise<void>; // replaces the spec 00 stub
```

`buildCodegenJobConsumerOptions` returns:

```ts
{
  redisUrl: serviceConfiguration.redisUrl,
  streamKey: CODEGEN_JOBS_STREAM, groupName: CODEGEN_WORKERS_GROUP, workerNamePrefix: 'codegen',
  concurrency: serviceConfiguration.codegenWorkerConcurrency,
  maxAttempts: serviceConfiguration.jobMaxAttempts, retryDelaysMs: JOB_RETRY_DELAYS_MS,
  leaseExtendIntervalMs: serviceConfiguration.jobLeaseExtendIntervalMs,
  reclaimIdleAfterMs: serviceConfiguration.jobReclaimIdleMs,
  blockTimeoutMs: serviceConfiguration.jobBlockTimeoutMs,
  parsePayload: parseCodegenJobPayload,
  handleJob: routeCodegenJobToProcessor,
  onJobDeadLettered: (input) => markDeadLetteredCodegenJobAsFailed(input, deadLetterDependencies),
  log: logGenerationPipelineEvent,
}
```

Events published by the create processor (in this order on the happy path):

| When        | Stream  | Event                                                                                                                                                               |
| ----------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| start       | legacy  | `{ type: 'claimed', jobId, codeGenerationId, planId, workerId, message: 'Worker started generating code.', createdAt }`                                             |
| start       | project | `{ type: 'turn_started', projectId, turnId, kind: 'create', createdAt }`                                                                                            |
| no template | legacy  | `{ type: 'sandbox_status', …, status: 'unsupported', message: 'Preview is only available for React and Next.js projects.' }`                                        |
| title seen  | legacy  | `{ type: 'artifact_metadata', jobId, codeGenerationId, planId, workerId, artifactId: artifactId ?? codeGenerationId, title: title ?? 'Generated code', createdAt }` |
| each delta  | legacy  | `{ type: 'xml_chunk', jobId, codeGenerationId, planId, workerId, chunkIndex, delta, createdAt }`                                                                    |
| unsafe path | legacy  | `{ type: 'stage_log', stage: 'starter.merge.unsafe_path_dropped', level: 'warn', message: 'Dropped a generated file with an unsafe path.', metadata: { path }, … }` |
| committed   | project | `{ type: 'revision_committed', projectId, turnId, revisionId, revisionNumber, source: 'create', fileCount, changedPaths, createdAt }`                               |
| committed   | project | `{ type: 'turn_completed', projectId, turnId, revisionId, summary: title, createdAt }`                                                                              |
| committed   | legacy  | `{ type: 'completed', jobId, codeGenerationId, planId, workerId, filesCount, actionsCount, createdAt }`                                                             |
| failure     | project | `{ type: 'turn_failed', projectId, turnId, reason, message, createdAt }`                                                                                            |
| failure     | legacy  | `{ type: 'error', jobId, codeGenerationId, planId, workerId, message, createdAt }`                                                                                  |

Preview jobs enqueued (via `previewJobQueue.enqueueJob`,
`deduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS`):

```ts
// warm (R6)
{ jobId: buildPreviewEnsureJobId(projectId, null),
  payload: { kind: 'preview.ensure', projectId, userId, revisionId: null, triggeredByTurnId: turnId, reason: 'warm_for_create' } }
// apply (R12)
{ jobId: buildPreviewEnsureJobId(projectId, revisionId),
  payload: { kind: 'preview.ensure', projectId, userId, revisionId, triggeredByTurnId: turnId, reason: 'revision_committed' } }
```

Log stages: `codegen.create.start`, `codegen.create.replay_skipped`,
`codegen.create.llm.completed` (`characters`, `files`),
`codegen.create.revision.committed` (`revisionId`, `fileCount`,
`wasAlreadyCommitted`), `codegen.create.transcript.save_failed`,
`codegen.create.turn_no_longer_running`,
`codegen.create.preview_enqueue_failed`, `codegen.create.failed` (`reason`),
`codegen.consumer.dead_letter.unreadable`,
`codegen.consumer.dead_letter.turn_already_finished`,
`codegen.consumer.dead_letter.marked_failed`. Fields: `jobId`, `projectId`,
`turnId`, `codeGenerationId`, `workerName` and counts only.

## Changes

1. `apps/code-generation-worker/src/features/code-generation/create-prompts.ts`
   (new) — prompt constants and builders per Contracts, copied from
   `prompts.ts:12-74`.
2. `apps/code-generation-worker/src/features/code-generation/starter-app-files.ts`
   (new) — `buildFullAppFilesFromStarterAndGeneratedFiles`, modelled on
   `sandbox-preview-runner.ts:164-200`.
3. `apps/code-generation-worker/src/features/code-generation/starter-files.ts` —
   no behaviour change; keep every existing export (spec 08 imports
   `sanitizeGeneratedFilePath` and `getSandboxTemplateAlias`). Only add a header
   note that starter merging now happens before the revision commit.
4. `apps/code-generation-worker/src/features/code-generation/create-job-repository.ts`
   (new) — `CreateJobRepository` + `PostgresCreateJobRepository`, conditional
   updates per Contracts.
5. `apps/code-generation-worker/src/features/code-generation/create-job-processor.ts`
   — replace the spec 00 stub with `CreateGenerationJobProcessor`,
   `processCreateJob`, `mapCreateJobErrorToTurnFailure`. Algorithm below.
6. `apps/code-generation-worker/src/features/code-generation/codegen-job-consumer.ts`
   — replace the spec 00 stub (which called the legacy `startWorker`) with the
   durable consumer and the dead-letter handler. Module-level
   `let activeCodegenJobConsumer: CodegenJobConsumerHandle | null = null;`
   `start` creates it (injectable class for tests:
   `createConsumer = (options) => new RedisStreamJobConsumer(options)`), awaits
   `start()`, logs `codegen.consumer.start` with stream, group and concurrency.
   `stop` awaits `activeCodegenJobConsumer?.stop()`.
7. `apps/code-generation-worker/src/features/code-generation/__fixtures__/`
   (new) — `landing-page-create-reply.xml` (Bolt artifact, title "Pet adoption
   landing page", files `package.json`, `src/App.tsx`,
   `src/components/hero.tsx`, one shell action), `unsafe-path-create-reply.xml`
   (adds `../../etc/passwd` and `node_modules/x.js`), `empty-create-reply.xml`
   (artifact with only a shell action).
8. `apps/code-generation-worker/src/features/code-generation/__test-helpers__/`
   (new) — `in-memory-create-job-repository.ts` (same conditional rules as
   Postgres), `fixture-bolt-artifact-parser.ts` (a tiny parser used only by
   tests because spec 02's parser is a stub here: regex over
   `<boltAction type="file" filePath="…"><![CDATA[…]]></boltAction>` for the
   fixtures above; returns a `ParsedBoltArtifact`), `create-job-test-setup.ts`
   (builds a processor wired to all fakes and returns them for assertions).
9. Tests (new): `starter-app-files.test.ts`, `create-prompts.test.ts`,
   `create-job-processor.test.ts`, `codegen-job-consumer.test.ts`,
   `create-job-repository.integration.test.ts` (skips without Postgres).
10. `docs/learn/06-codegen-create-worker.md` (new) — learning note.

Untouched on purpose (dead after this spec; spec 99 deletes them): `worker.ts`,
`jobs.ts`, `repository.ts`, `events.ts`, `openrouter.ts`, `prompts.ts`,
`artifact-parser.ts`, `sandbox-preview-runner.ts`, `errors.ts`, `config.ts`.
`sandbox-control-server.ts` belongs to spec 09.

### `CreateGenerationJobProcessor.processCreateJob` algorithm

```
processCreateJob(payload, context):
  Step 1  turnStart = turnRepository.markTurnAsRunningIfStillQueued(payload.turnId)
          'missing'          → throw new PermanentJobFailure(`Turn ${turnId} does not exist.`)
          'already_finished' → log info codegen.create.replay_skipped; return
          'started' | 'already_running' → continue (already_running = a crashed attempt is being retried)
  Step 2  createJobRepository.markCodeGenerationAsRunning({ codeGenerationId, workerName: context.workerName })
          (false is fine: logged at debug, the turn is the source of truth)
  Step 3  publish legacy claimed + project turn_started
  Step 4  ensurePreviewSandboxStartsWarming(payload)          // R6 / R7
          template = getCodegenPreviewTemplate(techStack)
          null → markCodeGenerationSandboxAsUnsupported + legacy sandbox_status unsupported
          else → enqueuePreviewJobSafely(warm job)
  Step 5  try:
            result = await streamCreateReplyFromModel(payload, context)   // R8
            artifact = parseArtifact(result.text)
            if artifact.files.length === 0 → failTurn(no_changes, 'The model finished without writing any files.'); return
            fullApp = await buildFullAppFiles({ techStack, generatedFiles: artifact.files })
            publish one stage_log per fullApp.droppedUnsafePaths entry
            title = artifact.title ?? payload.generatedPlan.title ?? 'Generated app'
            committed = await revisionStore.commitRevision({ projectId, turnId, parentRevisionId: null,
                          source: 'create', techStack, title, files: fullApp.files })
            turnXmlKey = await saveTranscriptSafely(payload, result, artifact, committed, title)
            moved = await turnRepository.markTurnAsCompleted({ turnId, resultRevisionId: committed.revisionId,
                          assistantSummary: title, turnXmlKey })
            if !moved → log warn codegen.create.turn_no_longer_running (the stale reaper may have failed it)
            await createJobRepository.markCodeGenerationAsCompleted(codeGenerationId)
            publish revision_committed, turn_completed, legacy completed
            await enqueuePreviewJobSafely(apply job)                  // R12, R15
          catch error:
            failure = mapCreateJobErrorToTurnFailure(error)
            if failure === null → throw error                          // R14: queue retries
            await failTurn(failure.reason, failure.message)            // R13
```

`streamCreateReplyFromModel`: builds `LlmChatRequest`
`{ purpose: 'create', promptVersion: CREATE_PROMPT_VERSION, model: configuration.codegenModel, fallbackModel: configuration.fallbackModel ?? null, messages: buildCreateGenerationMessages(payload), temperature: configuration.codegenTemperature, maxOutputTokens: null, turnId, codeGenerationId, continuationBoundaryTag: CREATE_CONTINUATION_BOUNDARY_TAG }`;
creates the incremental parser with `onArtifactMetadata` → legacy
`artifact_metadata` (once); `onTextDelta(delta, chunkIndex)` → legacy
`xml_chunk` then `incrementalParser.pushChunk(delta)`. After the call,
`await context.extendLease()` once (the consumer also extends leases on its own
timer, spec 01).

`failTurn(reason, message)`:
`turnRepository.markTurnAsFailed({ turnId, reason, message })`,
`createJobRepository.markCodeGenerationAsFailed({ codeGenerationId, message })`,
publish project `turn_failed` and legacy `error`, log `codegen.create.failed`.

`mapCreateJobErrorToTurnFailure(error)`:

| Error                                                       | Reason               | Message                                                                |
| ----------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------- |
| `LlmCallFailedError` with `idle_timeout` or `total_timeout` | `llm_timeout`        | `The model took too long to answer. Please try again.`                 |
| `LlmCallFailedError` with `truncated`                       | `llm_truncated`      | `The model reply was too long and got cut off. Try a smaller request.` |
| any other `LlmCallFailedError`                              | `llm_provider_error` | `The model provider failed: <error.message>`                           |
| `RevisionConflictError`                                     | `conflict`           | `The project changed while this generation was running.`               |
| `PermanentJobFailure`                                       | —                    | `null` (rethrow; the consumer dead-letters it)                         |
| anything else                                               | —                    | `null` (rethrow; the queue retries)                                    |

`saveTranscriptSafely`:
`serializeTranscript({ turnId, threadId, kind: 'create', baseRevisionId: null, resultRevisionId: committed.revisionId, userMessage: payload.prompt, contextFilePaths: [], model: result.modelUsed, promptVersion: CREATE_PROMPT_VERSION, rawModelOutput: result.text, summary: title, editOutcomes: artifact.files.map(f => ({ path: f.path, status: 'applied', detail: 'create' })) })`
→ `revisionStore.saveTurnTranscriptXml({ projectId, threadId, turnId, xml })`;
on any error log `codegen.create.transcript.save_failed` and return `null`.

`enqueuePreviewJobSafely(job)`:
`try { await previewJobQueue.enqueueJob({ ...job, deduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS }) } catch (error) { log warn codegen.create.preview_enqueue_failed }`.

### `markDeadLetteredCodegenJobAsFailed` algorithm

```
if envelope === null → log error codegen.consumer.dead_letter.unreadable { rawEntryLength }; return
payload = parseCodegenJobPayload(envelope.payload)   // throws (invalid payload) → same unreadable log; return
message = `This job failed too many times: ${errorMessage}`.slice(0, 1000)
moved = await turnRepository.markTurnAsFailed({ turnId: payload.turnId, reason: 'dead_letter', message })
if !moved → log warn codegen.consumer.dead_letter.turn_already_finished { jobId, turnId }; return
if payload.kind === 'codegen.create':
   await createJobRepository.markCodeGenerationAsFailed({ codeGenerationId: payload.codeGenerationId, message })
   publish legacy error { jobId: envelope.jobId, codeGenerationId, planId, workerId: 'dead-letter', message }
publish project turn_failed { projectId, turnId, reason: 'dead_letter', message }
log warn codegen.consumer.dead_letter.marked_failed { jobId, turnId, kind }
```

## Edge cases

- **E1** Job re-delivered after the worker crashed mid-stream (turn still
  `running`) → processor runs again; a revision committed by the crashed attempt
  is returned by the idempotent commit (R4, R11).
- **E2** Job re-delivered after success (turn `completed`) → skipped with no
  model call and no events (R4).
- **E3** Turn row deleted (project deleted) → `PermanentJobFailure`,
  dead-lettered once (R5).
- **E4** `react-native` stack → no preview job, `unsupported` sandbox status
  (R7).
- **E5** Model reply contains `../../etc/passwd` and `node_modules/x.js` → both
  dropped with warnings, the rest committed (R10).
- **E6** Generated `package.json` drops a starter dependency → merged result
  still has it (R10).
- **E7** Generated `components/ui/button.tsx` (Next.js) → starter version wins
  (R10).
- **E8** Starter folder missing on disk (`getStarterFiles` returns `[]`) →
  revision contains only generated files; a `stage_log` warn
  `starter.merge.starter_missing` is published (R10).
- **E9** Model reply with only a shell action → `no_changes` (R9).
- **E10** Model times out after 200 chunks → `llm_timeout`, the browser already
  saw the chunks and now gets `error` (R13).
- **E11** Postgres down when committing → error rethrown, queue retries with
  backoff, dead-letters after `JOB_MAX_ATTEMPTS` (R14, R3).
- **E12** Redis down when enqueueing the apply job → logged; revision and turn
  are already saved; heartbeat reconcile fixes the preview later (R15).
- **E13** Stale reaper failed the turn while the model was still writing →
  revision is committed, turn stays `failed`, warning logged, events still
  published (R11).
- **E14** Dead-lettered `codegen.edit` job → turn failed and `turn_failed`
  published, no `code_generation` update (R3).

## Test plan

TDD order: starter merge and prompts (pure) → processor with fakes → consumer
options and dead-letter handler → repository integration.

- **TP01** (R10, E6) Merging a generated `package.json` without `react-dom` into
  the Vite starter keeps both starter and generated dependencies → merged JSON ·
  `apps/code-generation-worker/src/features/code-generation/starter-app-files.test.ts`
- **TP02** (R10, E5) Unsafe generated paths are dropped and reported in
  `droppedUnsafePaths`, safe ones kept → file list and dropped list ·
  `apps/code-generation-worker/src/features/code-generation/starter-app-files.test.ts`
- **TP03** (R10, E7) A generated `components/ui/button.tsx` for Next.js is
  replaced by the starter file, while a generated `app/page.tsx` overrides the
  starter page → contents ·
  `apps/code-generation-worker/src/features/code-generation/starter-app-files.test.ts`
- **TP04** (R10) The result is sorted by path and contains every starter file
  plus every new generated file → paths ·
  `apps/code-generation-worker/src/features/code-generation/starter-app-files.test.ts`
- **TP05** (R8) Create messages contain the stack prompt with the new CDATA rule
  and a user JSON with `userQuery`, `approvedPlan` and `queryMeaning` → message
  text ·
  `apps/code-generation-worker/src/features/code-generation/create-prompts.test.ts`
- **TP06** (R6, R11, R12) A full successful create job (fixture reply) leaves
  the turn completed with a result revision, the code generation row completed
  with no code columns written, revision 1 in the in-memory store, and two
  preview jobs (warm then apply) in the queue → repository states, store
  contents, queued payloads ·
  `apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts`
- **TP07** (R6, R8, R12) The happy path publishes, in order, legacy `claimed`,
  project `turn_started`, legacy `artifact_metadata` once, legacy `xml_chunk`
  events with chunk indexes 0..n, project `revision_committed`,
  `turn_completed`, legacy `completed` with the fixture's file and action counts
  → event lists per stream ·
  `apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts`
- **TP08** (R6) The LLM request uses purpose `create`, prompt version
  `create@1`, the configured model, fallback model and the `</boltAction>`
  boundary tag → recorded request ·
  `apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts`
- **TP09** (R4, E2) A job for an already completed turn makes no model request,
  publishes nothing and enqueues nothing → empty recordings ·
  `apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts`
- **TP10** (R4, R11, E1) A job for a turn still `running` whose revision was
  already committed finishes with the original revision id and
  `wasAlreadyCommitted` → turn result equals first revision ·
  `apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts`
- **TP11** (R5, E3) A job whose turn does not exist throws `PermanentJobFailure`
  → error type ·
  `apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts`
- **TP12** (R7, E4) A `react-native` job marks the sandbox unsupported,
  publishes the unsupported status with the exact message, and enqueues no
  preview job → repository flag, event, empty queue ·
  `apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts`
- **TP13** (R9, E9) A reply with only a shell action fails the turn with
  `no_changes` and the exact message and commits nothing → turn failure, empty
  store ·
  `apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts`
- **TP14** (R13, E10) An `idle_timeout`, a `truncated` and a `provider_error`
  from the fake LLM client fail the turn with `llm_timeout`, `llm_truncated`,
  `llm_provider_error`, mark the code generation failed, publish `turn_failed` +
  legacy `error`, and do not throw → states and events ·
  `apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts`
- **TP15** (R14) A commit that throws `RevisionConflictError` fails the turn
  with `conflict`; a commit that throws a plain `Error('connection refused')` is
  rethrown and leaves the turn `running` → failure reason / thrown error ·
  `apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts`
- **TP16** (R15, E12) An apply-job enqueue that throws still leaves the turn
  completed and the events published → turn state and events ·
  `apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts`
- **TP17** (R11) A transcript save that throws is logged and the turn is still
  completed with `turnXmlKey` null → turn record ·
  `apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts`
- **TP18** (R11, E13) When the turn was already failed by the reaper, the
  revision is still committed and events are still published → store contents
  and events ·
  `apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts`
- **TP19** (R1) The consumer options use the codegen stream, group, configured
  concurrency and attempts, `parseCodegenJobPayload` and the router → option
  values ·
  `apps/code-generation-worker/src/features/code-generation/codegen-job-consumer.test.ts`
- **TP20** (R1, R2) Starting with an injected consumer factory starts the
  consumer once, and stopping calls its stop → recorded start/stop on a fake
  consumer object ·
  `apps/code-generation-worker/src/features/code-generation/codegen-job-consumer.test.ts`
- **TP21** (R3) A dead-lettered create job fails its turn with `dead_letter`,
  fails the code generation, and publishes `turn_failed` + legacy `error` →
  states and events ·
  `apps/code-generation-worker/src/features/code-generation/codegen-job-consumer.test.ts`
- **TP22** (R3, E14) A dead-lettered edit job fails only the turn; an unreadable
  envelope changes nothing → states and events ·
  `apps/code-generation-worker/src/features/code-generation/codegen-job-consumer.test.ts`
- **TP23** (R6, R11, R13) The Postgres create-job repository moves
  `queued→running→completed`, refuses to complete a `failed` row, and refuses to
  fail a `completed` row (skips without Postgres) → returned booleans and row
  status ·
  `apps/code-generation-worker/src/features/code-generation/create-job-repository.integration.test.ts`

- **TP24** (R3) A dead-lettered create job whose turn is already `completed`
  leaves the turn completed, does not fail the `code_generation` row and
  publishes no `turn_failed` or legacy `error` → states and events ·
  `apps/code-generation-worker/src/features/code-generation/codegen-job-consumer.test.ts`
- **TP25** (R10, E6) A generated `package.json` that is not valid JSON is kept
  exactly as generated and the build does not throw → file content ·
  `apps/code-generation-worker/src/features/code-generation/starter-app-files.test.ts`
- **TP26** (R3) A dead-letter envelope whose payload fails
  `parseCodegenJobPayload` (a `codegen.create` without `codeGenerationId`)
  changes no turn or row and publishes nothing → states and events ·
  `apps/code-generation-worker/src/features/code-generation/codegen-job-consumer.test.ts`
- **TP27** (R8, R10) When the streamed deltas differ from the final
  `result.text` (a continuation dropped a cut-off file), every delta is still
  published as `xml_chunk` with increasing `chunkIndex`, and the revision is
  built from `result.text` only → events and store contents ·
  `apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts`
- **TP28** (R13) `mapCreateJobErrorToTurnFailure` maps every `LlmFailureReason`
  (`idle_timeout`, `total_timeout` → `llm_timeout`; `truncated` →
  `llm_truncated`; `provider_error`, `empty_response`, `content_filtered`,
  `missing_api_key` → `llm_provider_error`) and returns `null` for
  `PermanentJobFailure` and plain errors → mapped values ·
  `apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts`

- **TP29** (R10, E5) A create reply with `../../etc/passwd` and
  `node_modules/x.js` commits a revision without them and publishes one warn
  `stage_log` `starter.merge.unsafe_path_dropped` per dropped path → store
  contents and events ·
  `apps/code-generation-worker/src/features/code-generation/create-job-processor.test.ts`

## Out of scope

- The Redis Streams consumer itself, retries, reclaim and dead-letter stream —
  spec 01.
- The real Bolt parser and incremental parser — spec 02; the real revision store
  — spec 03; the real LLM client — spec 05.
- Creating the project, thread, turn and `code_generation` rows and enqueueing
  `codegen.create` — spec 13.
- Booting, applying and repairing the sandbox — spec 08; repair turns — spec 07.
- Deleting the legacy worker files — spec 99.
- Incremental file sync into the sandbox while the model streams (dropped: the
  preview manager applies the committed revision; decisions D8).

## Open questions

- **Q1** Should create jobs keep streaming `xml_chunk` events through Redis
  Streams for every delta (one `XADD` per delta), or batch them every 100 ms? —
  default: one event per delta, same as today's `PUBLISH` per delta
  (`openrouter.ts:124-133`) — blocks: nothing.
- **Q2** For Expo (`react-native`) projects, should a revision still be
  committed even though there is no preview? — default: yes, the revision is
  committed and the turn completes; only the preview is skipped — blocks:
  nothing.

- **Q3** A retried create job (turn `running`) whose first attempt already
  committed revision 1 calls the model again; if the second reply has no files
  or the model fails, the turn fails with `no_changes`/`llm_*` although revision
  1 is HEAD, and `xml_chunk` restarts at index 0 in the same legacy stream.
  Should the processor look up an existing commit for the turn before calling
  the model? — default: none chosen; blocks: E1 behaviour beyond TP10.
- **Q4** A reply that ends with `stop` but leaves the artifact unclosed
  (`isComplete: false`, `incompleteFilePath` set) is committed without the
  cut-off file. Fail with `llm_truncated` or warn? — traces to no R-id.
- **Q5** `sanitizeGeneratedFilePath` keeps `./` and trailing-slash paths
  (`src/`); spec 03 then throws `InvalidRevisionFilePathError`, which the mapper
  rethrows, so the job retries until dead-lettered. Drop such paths in the build
  step, and map `InvalidRevisionFilePathError` to a permanent turn failure? —
  conflicts with Change 3 "no behaviour change".
- **Q6** `generatedPlan.title` may be `''`; `??` does not fall back, so the
  revision title and turn summary become empty. Treat blank as missing?
- **Q7** R1 stops the legacy BLPOP worker, the only consumer of
  `codegen:workers` and `codegen:restore`, while the backend and orchestrator
  still push there until spec 13 merges. Deploy-order rule or flag? — traces to
  no R-id.
- **Q8** `startCodegenJobConsumer` rejecting at boot (Redis down) is an
  unhandled rejection in `index.ts`; SIGTERM before the consumer is assigned
  makes `stop` a no-op. Expected behaviour? — traces to no R-id.
- **Q9** A failed create turn leaves the warm sandbox running until idle
  timeout; should failure enqueue `preview.stop`? — spec 08 cost question.
- **Q10** (review F3) The dead-letter message embeds the raw last handler error
  (often a driver message with hosts or SQL) in stored rows and browser events.
  Store and publish a fixed sentence and log the raw error instead? Needs R3,
  the algorithm line and TP21 amended together — traces to R3.

## Verification

```
bun test apps/code-generation-worker/src/features/codegen
bunx turbo run check-types --filter=code-generation-worker
docker compose up -d postgres && bun test apps/code-generation-worker/src/features/code-generation/create-job-repository.integration.test.ts
bunx turbo run lint --filter='!mobile' && bun run format:check && bunx turbo run check-types --filter='!mobile' && bun test && bunx turbo run build --filter='!mobile'
bash .claude/scripts/repo-checks.sh .claude/worktrees/001-architecture-revamp-06 <base-sha>
```

Bun services have no lint script, so lint does not cover
`apps/code-generation-worker`; say so. Manual smoke only after specs 01, 02, 03,
05, 08 and 13 are merged: approve a plan, watch revision 1 appear in
`.data/revisions/` (local driver) and the preview load.

## How to write the code (beginner-friendly rules for this spec)

Follow `../coding-style.md`. For this spec in particular:

- Write it like a first-year student's first project: `processCreateJob` is a
  short list of numbered steps that call private methods with long names
  (`markTurnRunningOrSkipReplay`, `startWarmingPreviewSandbox`,
  `streamCreateReplyFromModel`, `commitFullAppAsFirstRevision`,
  `announceCreateJobSuccess`, `failCreateTurnWithReason`).
- Build each event object in its own small function
  (`buildLegacyClaimedEvent(payload, context)`) so the main flow stays readable.
- Keep the error mapping as one plain `if` chain in
  `mapCreateJobErrorToTurnFailure`, not a lookup object with functions.
- Repository methods are one query each with a one-line comment saying which
  status change they allow.
- No new validation: the payload was already validated by
  `parseCodegenJobPayload` in the consumer.

## Learning note

Write `docs/learn/06-codegen-create-worker.md`: why `BLPOP` lost jobs and what
"acknowledge only when done" changes, a picture of the create job (consumer →
processor → LLM → revision store → preview queue), why the revision is the full
app and not just the model's files, the meaning of "idempotent" shown with the
replay table (queued / running / completed), and how to watch a job with
`redis-cli XINFO GROUPS stream:jobs:codegen`. Glossary: consumer group, dead
letter, idempotent, warm sandbox, revision.
