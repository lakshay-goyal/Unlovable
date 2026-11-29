# Spec 08 — Preview manager worker

Feature: 001-architecture-revamp · Task: T08 · Tier: deep · P: P2,P6,P7 ·
Depends: T00

## Problem

Today the preview sandbox is owned by whichever generation job happens to run:
`SandboxPreviewRunner` is created inside `processJob`
(`apps/code-generation-worker/src/features/code-generation/jobs.ts:180-211`) and
inside `processRestoreJob` (`jobs.ts:125-147`). Every restore creates a
brand-new sandbox and never kills the previous one (`jobs.ts:114-137`, triggered
on every page open by
`apps/web/features/playground/components/code-playground.tsx:530-541` through
`apps/backend/src/modules/plans/controllers/plans.controller.ts:594-646`), so a
user who reloads three times pays for three sandboxes. Sandboxes are created
with `secure: false` (`sandbox-preview-runner.ts:117`) and default lifecycle, so
when nobody extends them they are killed and their warm state is lost. Restores
wait behind 10-minute generations because one serial loop serves both queues
(`worker.ts:32-64`). Every preview runs a full install and a production build
(`sandbox-preview-runner.ts:340-370`), even when only one file changed.

When this task is done, a dedicated **Preview Manager** consumer reads
`stream:jobs:preview` with its own concurrency. It keeps **one sandbox per
project** (DB partial unique index from spec 00 + a Redis lock), reuses a
running sandbox, resumes a paused one, or creates a new one after killing
leftovers. It writes only the files that changed between revisions, installs
only when `package.json` changed, restarts the dev server only when needed,
probes it, and reports the result as project events (plus legacy events so the
current web playground keeps working). A failing preview of an edit or repair
starts an automatic repair turn, up to a limit. The sandbox is a disposable copy
of the project's HEAD revision (decisions.md D5, D8).

## Requirements

- **R1** (P2) The E2B sandbox gateway shall create sandboxes with
  `lifecycle: { onTimeout: 'pause' }`, the configured `secure` flag
  (`serviceConfiguration.e2bSecure`), the given metadata and timeout, and shall
  return the new sandbox id.
- **R2** (P6) If the E2B SDK reports a sandbox as not found, then every gateway
  method shall return `'missing'` instead of throwing; if a foreground command
  exits with a non-zero code, then `runCommand` shall return
  `{ exitCode, stdout, stderr }` instead of throwing; a background command shall
  never produce an unhandled promise rejection.
- **R3** (P6) When a preview job is delivered, the preview job consumer shall
  route `preview.ensure` to the ensure processor and `preview.stop` to the stop
  processor; if the kind is unknown, then it shall throw `PermanentJobFailure`.
- **R4** (P6) When a preview job is dead-lettered, the preview job consumer
  shall mark the project's active preview session `failed` and publish
  `preview_failed` with `willRepair: false`.
- **R5** (P6) When an ensure job starts, the ensure processor shall acquire the
  project preview lock (`buildPreviewLockKey(projectId)`, TTL
  `previewLockTtlMs`); if the lock is held by another worker, then it shall
  throw `PreviewLockBusyError` so the queue retries the job later with backoff.
- **R6** (P6) When an ensure job names a revision, the ensure processor shall
  target the project's current `headRevisionId` (converging to HEAD), logging
  `codegen.preview.ensure.converging_to_head` when they differ.
- **R7** (P2) If the project's tech stack has no preview template, then the
  ensure processor shall publish `preview_failed` with message
  `Preview is only available for React and Next.js projects.` and a legacy
  `sandbox_status` of `unsupported`, and shall not create a sandbox.
- **R8** (P6) While a project has an active preview session with a sandbox, the
  ensure processor shall reuse it when running, resume it when paused, and
  replace it when missing; before creating a new sandbox it shall kill every
  leftover sandbox of the project so at most one sandbox per project exists.
- **R9** (P2) When an ensure job has `revisionId: null` (warm mode), the ensure
  processor shall only make sure a sandbox exists for the project and leave the
  session in `creating`.
- **R10** (P6) When applying a revision, the ensure processor shall write only
  files whose content differs from the revision the sandbox already shows,
  delete files that no longer exist, and drop paths rejected by
  `sanitizeGeneratedFilePath`.
- **R11** (P6) When the target revision's `package.json` sha256 differs from the
  session's `packageJsonSha256` (or the session has none), the ensure processor
  shall run the template's install command with `previewInstallTimeoutMs`;
  otherwise it shall skip install.
- **R12** (P6) The ensure processor shall restart the dev server only when the
  sandbox is new or resumed, install ran, or the previous probe was not healthy;
  it shall keep at most 6 000 characters of dev-server stderr and publish at
  most 50 stderr `stage_log` events per restart.
- **R13** (P2) When the probe says `healthy`, the ensure processor shall mark
  the session `ready` at the target revision with the preview URL, set the
  revision `build_status` to `passing`, and publish `preview_ready` (and the
  legacy `sandbox_ready`).
- **R14** (P7) If the probe is not healthy, the error is code-fixable and the
  job was triggered by a turn, then the ensure processor shall create a repair
  turn with attempt = (parent is a repair ? parent attempt : 0) + 1 when that
  number is at most `previewMaxRepairAttempts`, enqueue a `codegen.repair` job
  for it, and publish `preview_failed` with `willRepair: true`; otherwise it
  shall publish `preview_failed` with `willRepair: false`. In both cases it
  shall set the revision `build_status` to `failing`.
- **R15** (P2) If the probe says `up` (reachable but erroring), then the ensure
  processor shall still mark the session `ready` with the URL so the in-app
  error overlay is visible; if it says `down`, then it shall mark the session
  `failed` with the error text.
- **R16** (P6) While an ensure or stop job runs, the processor shall every 30
  seconds extend the sandbox timeout, extend the job lease and extend the lock;
  if extending the lock fails, then it shall stop the job with
  `PreviewLockLostError` before writing a final session status.
- **R17** (P6) If creating the E2B sandbox fails, then the ensure processor
  shall mark the session `failed`, publish `preview_failed` and the legacy
  `sandbox_error`, and finish the job without retry.
- **R18** (P2) When a stop job runs, the stop processor shall kill the active
  session's sandbox (treating `missing` as success), mark the session `stopped`
  with `endedAt`, and publish `preview_status` `stopped`.
- **R19** (P2) While the project has a linked `code_generation` row, the legacy
  mirror shall publish the matching legacy `sandbox_status` / `sandbox_ready` /
  `sandbox_error` event and update that row's `sandbox_*` columns; when there is
  no row it shall do nothing.
- **R20** (P6) The ensure and stop processors shall release the project lock in
  every outcome, including thrown errors.

## Decisions

- One Redis lock per project plus the DB partial unique index
  `preview_session_one_active_per_project_idx` — the lock serialises workers,
  the index is the last line of defence if a lock expires — decisions.md D8,
  spec 00 § A.
- Always converge to HEAD instead of the revision in the job — an old ensure job
  that arrives late must never roll the preview back; it also makes duplicate
  jobs harmless — decisions.md D7.
- No production build in the preview path; install only on `package.json` change
  — decisions.md D11, `sandbox-preview-runner.ts:340-370` is what goes away.
- Dev server restart only when needed; otherwise trust the dev server's hot
  reload after file writes — keeps edits fast.
- `PreviewLockBusyError` is a normal error (retried by the queue with
  `JOB_RETRY_DELAYS_MS`), not a `PermanentJobFailure`, because the other holder
  will finish soon — spec 00 § E.
- E2B create failure is final for that job (no retry) because the next heartbeat
  or page open enqueues a fresh ensure — avoids retry storms against a failing
  provider — decisions.md D7.
- `isUnfixableBuildError` is imported read-only from
  `features/codegen/errors.ts`; spec 99 moves it into this folder.
- `getSandboxTemplateAlias` and `sanitizeGeneratedFilePath` are imported
  read-only from `features/codegen/starter-files.ts` (owned by spec 06, exports
  kept).
- Every collaborator from another wave-1 spec is injected: lock provider (spec
  01), consumer class (spec 01), revision store (spec 03), codegen queue
  producer (spec 01). Tests use the spec 00 fakes.

## Contracts

Shared shapes (`SandboxGateway`, `PreviewJobPayload`, `ProjectStreamEvent`,
`TurnRepository`, `RevisionStore`, `RedisLockProvider`, `JobQueueProducer`,
`JobHandlerContext`, `serviceConfiguration`) are fixed in spec 00 § B, § E, § G,
§ H. This spec introduces:

```ts
// apps/code-generation-worker/src/features/preview/preview-constants.ts
export const PREVIEW_JOB_KEEPALIVE_INTERVAL_MS = 30_000;
export const PREVIEW_STDERR_TAIL_MAX_CHARACTERS = 6_000;
export const PREVIEW_STDERR_STAGE_LOG_LIMIT = 50;
export const PREVIEW_UNSUPPORTED_STACK_MESSAGE =
  'Preview is only available for React and Next.js projects.';
export const PREVIEW_DEV_SERVER_KILL_COMMAND =
  'pkill -f vite || true; pkill -f "next dev" || true; pkill -f next-server || true';

// apps/code-generation-worker/src/features/preview/preview-errors.ts
export class PreviewLockBusyError extends Error {} // 'Another worker is updating the preview for project <id>. The job will retry shortly.'
export class PreviewLockLostError extends Error {} // 'The preview lock for project <id> expired while the job was running.'

// apps/code-generation-worker/src/features/preview/preview-session-repository.ts
export type PreviewSessionRecord = typeof previewSession.$inferSelect;
export interface PreviewSessionRepository {
  findActivePreviewSessionForProject(
    projectId: string
  ): Promise<PreviewSessionRecord | null>;
  insertCreatingPreviewSession(input: {
    projectId: string;
    userId: string;
    templateAlias: string;
    now: Date;
  }): Promise<PreviewSessionRecord>;
  setPreviewSessionSandboxId(input: {
    sessionId: string;
    sandboxId: string;
    now: Date;
  }): Promise<void>;
  markPreviewSessionReady(input: {
    sessionId: string;
    revisionId: string;
    previewUrl: string;
    port: number;
    packageJsonSha256: string | null;
    readyAt: Date;
  }): Promise<void>;
  markPreviewSessionStopped(input: {
    sessionId: string;
    endedAt: Date;
  }): Promise<void>;
  markPreviewSessionFailed(input: {
    sessionId: string;
    errorMessage: string;
    endedAt: Date;
  }): Promise<void>;
  updateRevisionBuildStatus(input: {
    revisionId: string;
    buildStatus: 'passing' | 'failing';
  }): Promise<void>;
  findLatestCodeGenerationForProject(
    projectId: string
  ): Promise<{ id: string; jobId: string | null; planId: string } | null>;
  updateLegacyCodeGenerationSandboxColumns(input: {
    codeGenerationId: string;
    status: CodeGenerationSandboxStatus;
    sandboxId: string | null;
    templateAlias: string | null;
    previewUrl?: string | null;
    port?: number | null;
    errorMessage?: string | null;
    readyAt?: Date | null;
    now: Date;
  }): Promise<void>;
}
export class PostgresPreviewSessionRepository implements PreviewSessionRepository {
  constructor(database = db);
}

// apps/code-generation-worker/src/features/preview/dev-server-controller.ts
export type DevServerProbeVerdict = 'healthy' | 'up' | 'down';
export type PublishPreviewStageLog = (input: {
  level: 'warn' | 'debug';
  stage: string;
  message: string;
}) => Promise<void>;
export class DevServerController {
  constructor(dependencies: {
    sandboxGateway: SandboxGateway;
    publishStageLog: PublishPreviewStageLog;
  });
  restartDevServer(input: {
    sandboxId: string;
    template: CodegenPreviewTemplate;
    previewHost: string;
  }): Promise<void>;
  probeDevServer(input: {
    sandboxId: string;
    template: CodegenPreviewTemplate;
    timeoutMs: number;
  }): Promise<DevServerProbeVerdict>;
  readStderrTail(): string;
}

// apps/code-generation-worker/src/features/preview/preview-file-sync.ts
export type PreviewFileChanges = {
  filesToWrite: { path: string; content: string }[];
  pathsToDelete: string[];
};
export function calculatePreviewFileChanges(input: {
  previousFiles: RevisionFile[] | null;
  targetFiles: RevisionFile[];
  appDirectory: string;
}): PreviewFileChanges;
export function calculatePackageJsonSha256(
  files: RevisionFile[]
): string | null;

// apps/code-generation-worker/src/features/preview/legacy-codegen-preview-mirror.ts
export class LegacyCodegenPreviewMirror {
  constructor(dependencies: {
    sessionRepository: PreviewSessionRepository;
    publishLegacyCodegenEventSafely: (
      event: CodeGenerationStreamEvent
    ) => Promise<void>;
    clock: Clock;
  });
  mirrorSandboxStatus(input: {
    projectId: string;
    workerName: string;
    status: CodeGenerationSandboxStatus;
    message: string;
    sandboxId: string | null;
    templateAlias: string | null;
    port: number | null;
  }): Promise<void>;
  mirrorSandboxReady(input: {
    projectId: string;
    workerName: string;
    sandboxId: string;
    templateAlias: string;
    previewUrl: string;
    port: number;
  }): Promise<void>;
  mirrorSandboxError(input: {
    projectId: string;
    workerName: string;
    sandboxId: string | null;
    templateAlias: string | null;
    message: string;
  }): Promise<void>;
}

// apps/code-generation-worker/src/features/preview/job-keepalive-ticker.ts
export type RepeatingTimer = {
  start(task: () => Promise<void>, intervalMs: number): void;
  stop(): void;
};
export function createIntervalRepeatingTimer(): RepeatingTimer; // real setInterval, skips a tick while the previous task runs

// apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.ts
export type PreviewProcessorDependencies = {
  sessionRepository: PreviewSessionRepository;
  sandboxGateway: SandboxGateway;
  revisionStore: RevisionStore;
  turnRepository: TurnRepository;
  lockProvider: RedisLockProvider;
  codegenJobQueue: JobQueueProducer<CodegenJobPayload>;
  publishProjectEventSafely: (event: ProjectStreamEvent) => Promise<void>;
  legacyMirror: LegacyCodegenPreviewMirror;
  createDevServerController: (
    publishStageLog: PublishPreviewStageLog
  ) => DevServerController;
  createRepeatingTimer: () => RepeatingTimer;
  clock: Clock;
  configuration: Pick<
    ServiceConfiguration,
    | 'previewLockTtlMs'
    | 'previewSandboxIdleTimeoutMs'
    | 'previewInstallTimeoutMs'
    | 'previewProbeTimeoutMs'
    | 'previewMaxRepairAttempts'
  >;
};
export class PreviewEnsureJobProcessor {
  constructor(dependencies: PreviewProcessorDependencies);
  processEnsureJob(
    payload: PreviewEnsureJobPayload,
    context: JobHandlerContext
  ): Promise<void>;
}
// apps/code-generation-worker/src/features/preview/preview-stop-job-processor.ts
export class PreviewStopJobProcessor {
  constructor(dependencies: PreviewProcessorDependencies);
  processStopJob(
    payload: PreviewStopJobPayload,
    context: JobHandlerContext
  ): Promise<void>;
}

// apps/code-generation-worker/src/features/preview/preview-job-consumer.ts (replaces the spec 00 stub; same exports)
export function createPreviewJobRouter(processors: {
  ensure: PreviewEnsureJobProcessor;
  stop: PreviewStopJobProcessor;
}): (
  envelope: JobEnvelope<PreviewJobPayload>,
  context: JobHandlerContext
) => Promise<void>;
export function createPreviewDeadLetterHandler(dependencies: {
  sessionRepository: PreviewSessionRepository;
  publishProjectEventSafely: (event: ProjectStreamEvent) => Promise<void>;
  clock: Clock;
}): JobConsumerOptions<PreviewJobPayload>['onJobDeadLettered'];
export function startPreviewJobConsumer(): Promise<void>;
export function stopPreviewJobConsumer(): Promise<void>;
```

Repository queries (drizzle; every write sets `updatedAt: now`):

| Method                                     | SQL shape                                                                                                                                                                                                                                                 |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `findActivePreviewSessionForProject`       | `SELECT * FROM preview_session WHERE project_id = $1 AND status IN ('creating','ready','paused') LIMIT 1`                                                                                                                                                 |
| `insertCreatingPreviewSession`             | `INSERT … (id = randomUUID(), status 'creating', started_at = now) RETURNING *`; on error code `23505` → return `findActivePreviewSessionForProject(projectId)`                                                                                           |
| `setPreviewSessionSandboxId`               | `UPDATE preview_session SET sandbox_id = $2 WHERE id = $1`                                                                                                                                                                                                |
| `markPreviewSessionReady`                  | `UPDATE … SET status 'ready', revision_id, preview_url, port, package_json_sha256, ready_at, paused_at = NULL, error_message = NULL WHERE id = $1 AND status IN ('creating','ready','paused')`                                                            |
| `markPreviewSessionStopped`                | `UPDATE … SET status 'stopped', ended_at WHERE id = $1 AND status IN ('creating','ready','paused')`                                                                                                                                                       |
| `markPreviewSessionFailed`                 | `UPDATE … SET status 'failed', error_message, ended_at WHERE id = $1 AND status IN ('creating','ready','paused')`                                                                                                                                         |
| `updateRevisionBuildStatus`                | `UPDATE revision SET build_status = $2 WHERE id = $1`                                                                                                                                                                                                     |
| `findLatestCodeGenerationForProject`       | `SELECT id, job_id, plan_id FROM code_generation WHERE project_id = $1 ORDER BY created_at DESC LIMIT 1`                                                                                                                                                  |
| `updateLegacyCodeGenerationSandboxColumns` | same column mapping as `features/codegen/repository.ts:85-112` (`sandbox_status`, `sandbox_id`, `sandbox_template`, `sandbox_preview_url`, `sandbox_port`, `sandbox_error_message`, `sandbox_ready_at`, `updated_at`), only keys that are not `undefined` |

Events published (all through the injected publishers, "safely"):

| Moment             | Project event (`ProjectStreamEvent`)                                                                        | Legacy event (only when a code_generation row exists)                 |
| ------------------ | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| unsupported stack  | `preview_failed { revisionId, message: PREVIEW_UNSUPPORTED_STACK_MESSAGE, willRepair: false }`              | `sandbox_status { status: 'unsupported' }`                            |
| resuming paused    | `preview_status { status: 'starting', message: 'Resuming your paused preview.' }`                           | `sandbox_status { status: 'starting' }`                               |
| creating sandbox   | `preview_status { status: 'creating', message: 'Creating a preview sandbox.' }`                             | `sandbox_status { status: 'creating' }`                               |
| writing files      | `preview_status { status: 'applying', message: 'Updating <n> files in the preview.' }`                      | `sandbox_status { status: 'syncing' }`                                |
| install            | `preview_status { status: 'installing', message: 'Installing dependencies because package.json changed.' }` | `sandbox_status { status: 'installing' }`                             |
| dev server restart | `preview_status { status: 'starting', message: 'Starting the preview server.' }`                            | `sandbox_status { status: 'starting' }`                               |
| healthy            | `preview_ready { revisionId, sandboxId, previewUrl }`                                                       | `sandbox_status { status: 'ready' }` then `sandbox_ready`             |
| up with errors     | `preview_ready …` then `preview_failed { willRepair }`                                                      | `sandbox_ready` (message note as `sandbox-preview-runner.ts:406-410`) |
| down               | `preview_failed { message, willRepair }`                                                                    | `sandbox_error`                                                       |
| stopped            | `preview_status { status: 'stopped', message: 'The preview was stopped.' }`                                 | `sandbox_status { status: 'stopped' }`                                |
| stderr lines       | `stage_log { stage: 'preview.dev_server.stderr', level: 'warn', turnId: null }`                             | —                                                                     |

Log stages: `codegen.preview.ensure.start`, `codegen.preview.ensure.lock_busy`,
`codegen.preview.ensure.converging_to_head`,
`codegen.preview.ensure.project_missing`,
`codegen.preview.ensure.sandbox_reused`,
`codegen.preview.ensure.sandbox_resumed`,
`codegen.preview.ensure.sandbox_missing`,
`codegen.preview.ensure.sandbox_created`,
`codegen.preview.ensure.leftover_killed`, `codegen.preview.ensure.warm_done`,
`codegen.preview.ensure.files_applied` (`{ written, deleted }`),
`codegen.preview.ensure.install_skipped`, `codegen.preview.ensure.probe_result`
(`{ verdict }`), `codegen.preview.ensure.repair_enqueued`
(`{ repairTurnId, repairAttempt }`), `codegen.preview.ensure.repair_skipped`
(`{ reason: 'limit' | 'unfixable' | 'no_trigger' | 'turn_active' }`),
`codegen.preview.ensure.lock_lost`, `codegen.preview.stop.done`,
`codegen.preview.dead_lettered`. Fields are ids, counts and verdicts only.

## Changes

Build order. (new) = new file. All paths under
`apps/code-generation-worker/src/features/preview/`.

1. `preview-constants.ts` (new) — the constants above.
2. `preview-errors.ts` (new) — the two error classes with the exact messages
   above.
3. `preview-file-sync.ts` (new) + `preview-file-sync.test.ts` (new) —
   `calculatePreviewFileChanges`: build a `Map` of previous path → content; for
   each target file run `sanitizeGeneratedFilePath` (import from
   `../codegen/starter-files`), skip `null` paths (log
   `codegen.preview.file_sync.unsafe_path_skipped`), add to `filesToWrite` as
   `${appDirectory}/${safePath}` when previous is `null` or content differs;
   every previous path not in the target set goes to `pathsToDelete` (also
   prefixed). `calculatePackageJsonSha256`: sha256 hex (`node:crypto`
   `createHash`) of the `package.json` content, or `null` when absent.
4. `e2b-sandbox-gateway.ts` (replaces stub) + `e2b-sandbox-gateway.test.ts`
   (new) — `class E2bSandboxGateway implements SandboxGateway`, constructor
   `({ sandboxSdk = Sandbox, secure, requestTimeoutMs = E2B_REQUEST_TIMEOUT_MS })`
   where `sandboxSdk` is the `e2b` `Sandbox` class (tests pass a fake class with
   the same static methods). Keeps
   `connectedSandboxes = new Map<string, Sandbox>()`. Method by method:
   - `createSandbox` →
     `sandboxSdk.create(templateAlias, { metadata, timeoutMs, secure, lifecycle: { onTimeout: 'pause' }, requestTimeoutMs })`,
     store in map, return `{ sandboxId }`.
   - `getSandboxState` → `sandboxSdk.getInfo(id)` → `info.state`
     (`'running' | 'paused'`); `SandboxNotFoundError` → `'missing'`.
   - `connectToSandbox` → `sandboxSdk.connect(id, { requestTimeoutMs })`
     (resumes a paused sandbox), store in map, `'connected'`; not found → delete
     from map, `'missing'`.
   - `extendSandboxTimeout` →
     `sandboxSdk.setTimeout(id, timeoutMs, { requestTimeoutMs })`;
     `pauseSandbox` → `sandboxSdk.pause(id)`; `killSandbox` →
     `sandboxSdk.kill(id)` then delete from map. Not found → `'missing'`.
   - `writeFiles` →
     `getConnectedSandbox(id).files.write(entries.map(file => ({ path: file.path, data: file.content })), { requestTimeoutMs })`
     (the array overload of `files.write`, e2b 2.28 `index.d.ts:4062`).
   - `deleteFiles` →
     `for (const path of paths) await sandbox.files.remove(path)`; a not-found
     error for one path is ignored.
   - `runCommand` →
     `sandbox.commands.run(command, { cwd, envs, timeoutMs, requestTimeoutMs })`
     → `{ exitCode, stdout, stderr }`; `CommandExitError` → return its
     `exitCode`, `stdout`, `stderr` (it implements `CommandResult`).
   - `startBackgroundCommand` →
     `void sandbox.commands.run(command, { background: true, cwd, envs, timeoutMs: 0, requestTimeoutMs, onStderr: (text) => input.onStderr?.(text) }).catch(() => {})`
     with the comment from `sandbox-preview-runner.ts:467-471` explaining why
     the timeout is `0` and the rejection is swallowed.
   - `getPreviewHost` → `getConnectedSandbox(id).getHost(port)`.
   - `private async getConnectedSandbox(id)` → map hit, else `connectToSandbox`
     first (throws `Error('Sandbox <id> is not available.')` when missing).
   - `createE2bSandboxGateway()` →
     `new E2bSandboxGateway({ secure: serviceConfiguration.e2bSecure })`.
     `E2B_REQUEST_TIMEOUT_MS = 120_000` constant in this file (same default as
     `features/codegen/config.ts:16`).
5. `job-keepalive-ticker.ts` (new) — `createIntervalRepeatingTimer()`:
   `setInterval`, with a boolean `isTaskRunning` so a slow task is never
   overlapped; `stop()` clears the interval.
6. `dev-server-controller.ts` (new) + `dev-server-controller.test.ts` (new) —
   `restartDevServer`: Step 1
   `runCommand(PREVIEW_DEV_SERVER_KILL_COMMAND, cwd appDir, timeoutMs 30_000)`
   ignoring the result; Step 2 reset `stderrTail = ''`,
   `stderrEventsPublished = 0`; Step 3
   `startBackgroundCommand(template.startCommand, { cwd: template.appDir, envs: template.kind === 'vite' ? { __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS: previewHost } : undefined, onStderr })`
   where `onStderr` appends to the tail and keeps the last
   `PREVIEW_STDERR_TAIL_MAX_CHARACTERS`, and publishes a `stage_log`
   (`preview.dev_server.stderr`, `warn`, last 1 000 chars of the chunk) only
   while `stderrEventsPublished < PREVIEW_STDERR_STAGE_LOG_LIMIT`.
   `probeDevServer`: run the shell script from `sandbox-preview-runner.ts:507`
   with the template port, `timeoutMs` from input; stdout contains `HEALTHY` →
   `'healthy'`, contains `UP` → `'up'`, else `'down'`.
7. `preview-session-repository.ts` (new) +
   `preview-session-repository.integration.test.ts` (new, skips without
   Postgres) — interface + `PostgresPreviewSessionRepository` per the SQL table;
   `export const previewSessionRepository = new PostgresPreviewSessionRepository()`.
8. `__test-helpers__/in-memory-preview-session-repository.ts` (new) — same
   semantics as Postgres, including the one-active-session rule (insert while
   one is active returns the existing row) and an inspectable `sessions` array
   and `revisionBuildStatuses` map.
9. `legacy-codegen-preview-mirror.ts` (new) +
   `legacy-codegen-preview-mirror.test.ts` (new) — each method: Step 1
   `findLatestCodeGenerationForProject(projectId)`; `null` → return. Step 2
   update the legacy columns (`status`, ids, URL, error; `readyAt` for ready).
   Step 3 publish the legacy event with `jobId: row.jobId ?? ''`,
   `codeGenerationId: row.id`, `planId: row.planId`, `workerId: workerName`,
   `createdAt: clock.now().toISOString()`; `sandbox_ready` is preceded by
   `sandbox_status 'ready'` exactly like `sandbox-preview-runner.ts:424-443`.
10. `preview-ensure-job-processor.ts` (new) +
    `preview-ensure-job-processor.test.ts` (new) — `processEnsureJob` in
    numbered private steps, each a method with a long name:
    1. `acquireProjectPreviewLockOrThrow` —
       `lockProvider.acquireLock({ lockKey: buildPreviewLockKey(projectId), ttlMs: previewLockTtlMs })`;
       `null` → log `lock_busy`, throw `PreviewLockBusyError`.
    2. Everything below runs in
       `try { … } finally { timer.stop(); await lock.release(); }`. Start the
       keep-alive timer
       (`createRepeatingTimer().start(keepJobAlive, PREVIEW_JOB_KEEPALIVE_INTERVAL_MS)`)
       where `keepJobAlive` = `context.extendLease()`,
       `lock.extend(previewLockTtlMs)` (false → set `hasLostLock = true`, log
       `lock_lost`), and
       `sandboxGateway.extendSandboxTimeout(currentSandboxId, previewSandboxIdleTimeoutMs)`
       when a sandbox id is known. Before every DB status write call
       `throwIfLockWasLost()` → `PreviewLockLostError`.
    3. `loadProjectOrStop` — `turnRepository.findProjectById`; `null` or
       `archivedAt` set → log `project_missing`, return.
    4. `chooseTargetRevisionId` — `payload.revisionId === null` → warm mode
       (`null`); otherwise `project.headRevisionId` (log `converging_to_head`
       when different); if HEAD is `null` in non-warm mode → treat as warm.
    5. `findPreviewTemplateOrReportUnsupported` —
       `getCodegenPreviewTemplate(project.techStack as TechStack)`; `null` →
       publish unsupported events (table), return.
    6. `reuseResumeOrDiscardActiveSession` — active session:
       `sandboxId === null` and `startedAt < now − previewLockTtlMs` →
       `markPreviewSessionFailed('The previous preview attempt did not finish.')`,
       discard; `sandboxId === null` and recent → keep session (create sandbox
       into it in step 7). With a sandbox: `getSandboxState` → `running`:
       `connectToSandbox`, `wasSandboxJustStarted = false`; `paused`: publish
       "Resuming" event, `connectToSandbox`, `wasSandboxJustStarted = true`;
       `missing` (or connect returns `missing`): `markPreviewSessionStopped`,
       log `sandbox_missing`, discard.
    7. `createSandboxForProject` (only when no usable sandbox) — kill leftovers:
       for each session row of the project that the previous step discarded and
       that had a `sandboxId`, `killSandbox` (log `leftover_killed`; `missing`
       is fine). Insert (or reuse the still-`creating` row) via
       `insertCreatingPreviewSession({ templateAlias: getSandboxTemplateAlias(template) })`;
       publish "creating" events;
       `createSandbox({ templateAlias, metadata: { app: 'unlovable', projectId, sessionId }, timeoutMs: previewSandboxIdleTimeoutMs })`;
       on error → `markPreviewSessionFailed(message)`, publish
       `preview_failed { willRepair: false }` and legacy `sandbox_error`, return
       (no throw, R17). Else `setPreviewSessionSandboxId`, log
       `sandbox_created`, `wasSandboxJustStarted = true`.
    8. Warm mode → log `warm_done`, return.
    9. `applyRevisionFilesToSandbox` —
       `targetFiles = revisionStore.loadRevisionFiles({ projectId, revisionId: target })`;
       `previousFiles = (sandbox reused or resumed) && session.revisionId ? revisionStore.loadRevisionFiles(session.revisionId) : null`;
       `calculatePreviewFileChanges`; publish "applying"; `writeFiles`;
       `deleteFiles`; log `files_applied`.
    10. `installDependenciesWhenPackageJsonChanged` — compare
        `calculatePackageJsonSha256(targetFiles)` with
        `session.packageJsonSha256`; equal and not null → log `install_skipped`;
        else publish "installing" and
        `runCommand(template.installCommand, { cwd: template.appDir, timeoutMs: previewInstallTimeoutMs })`;
        keep `installOutput = stderr + stdout` (last 6 000 chars) when
        `exitCode !== 0`; `didInstall = true`.
    11. `restartDevServerWhenNeeded` — needed when
        `wasSandboxJustStarted || didInstall || session.status !== 'ready'`;
        then publish "starting" and
        `devServer.restartDevServer({ previewHost: await sandboxGateway.getPreviewHost(sandboxId, template.port) })`.
    12. `probe` —
        `devServer.probeDevServer({ timeoutMs: previewProbeTimeoutMs })`, log
        `probe_result`.
    13. `reportHealthyPreview` (verdict `healthy`) —
        `previewUrl = 'https://' + host`;
        `markPreviewSessionReady({ revisionId: target, previewUrl, port: template.port, packageJsonSha256, readyAt: now })`;
        `updateRevisionBuildStatus(target, 'passing')`; publish `preview_ready`;
        `legacyMirror.mirrorSandboxReady`.
    14. `reportUnhealthyPreviewAndMaybeRepair` (verdict `up`/`down`) —
        `errorText = [devServer.readStderrTail(), installOutput].filter(Boolean).join('\n').slice(-PREVIEW_STDERR_TAIL_MAX_CHARACTERS) || 'The preview server did not respond.'`;
        `updateRevisionBuildStatus(target, 'failing')`;
        `willRepair = await tryStartRepairTurn(...)`; `up` →
        `markPreviewSessionReady` (URL), publish `preview_ready` then
        `preview_failed { willRepair }`, legacy `mirrorSandboxReady`; `down` →
        `markPreviewSessionFailed(errorText.slice(0, 2_000))`, publish
        `preview_failed { willRepair }`, legacy `mirrorSandboxError`.
    15. `tryStartRepairTurn` — returns `false` with log `repair_skipped` reason
        `no_trigger` when `payload.triggeredByTurnId` is `null`, `unfixable`
        when `isUnfixableBuildError(errorText)`, `limit` when
        `nextAttempt > previewMaxRepairAttempts`, `turn_active` when
        `createRepairTurn` returns `null`. Otherwise enqueue
        `{ kind: 'codegen.repair', projectId, threadId: parent.threadId, turnId: repair.id, parentTurnId: parent.id, userId: payload.userId, baseRevisionId: target, repairAttempt: nextAttempt, errorText, techStack }`
        with `jobId: repair.jobId`; log `repair_enqueued`; return `true`. An
        enqueue error is logged and returns `false` (the repair turn will be
        failed by the stale reaper of spec 16).
11. `preview-stop-job-processor.ts` (new) + `preview-stop-job-processor.test.ts`
    (new) — lock (busy → `PreviewLockBusyError`), find active session; none →
    log `stop.done`, return; `sandboxId` → `killSandbox` (`missing` ok);
    `markPreviewSessionStopped({ endedAt: now })`; publish "stopped" events
    (project + legacy mirror); release lock in `finally`.
12. `preview-job-consumer.ts` (replaces stub) + `preview-job-consumer.test.ts`
    (new) — `createPreviewJobRouter` (`switch` on `envelope.payload.kind`;
    default → `PermanentJobFailure('Unknown preview job kind "<kind>".')`);
    `createPreviewDeadLetterHandler` (envelope `null` → log
    `codegen.preview.dead_lettered`, return; else find active session for
    `envelope.payload.projectId` →
    `markPreviewSessionFailed('The preview job failed too many times: <errorMessage>')`
    and publish
    `preview_failed { revisionId: session.revisionId, willRepair: false }`).
    `startPreviewJobConsumer` builds production dependencies once
    (`previewSessionRepository`, `createE2bSandboxGateway()`,
    `createRevisionStoreFromEnvironment()`, `turnRepository`,
    `new RedisCommandLockProvider({ redisUrl })`,
    `new RedisStreamJobQueue<CodegenJobPayload>({ redisUrl, streamKey: CODEGEN_JOBS_STREAM, defaultDeduplicateForSeconds: JOB_DEDUPLICATE_SECONDS })`,
    `workerEventPublisher.publishProjectEventSafely`, a
    `LegacyCodegenPreviewMirror`, `systemClock`, `serviceConfiguration`) and a
    `RedisStreamJobConsumer<PreviewJobPayload>` with
    `streamKey PREVIEW_JOBS_STREAM`, `groupName PREVIEW_WORKERS_GROUP`,
    `workerNamePrefix 'preview'`, `concurrency previewWorkerConcurrency`,
    `maxAttempts jobMaxAttempts`, `retryDelaysMs JOB_RETRY_DELAYS_MS`,
    lease/reclaim/block values from `serviceConfiguration`,
    `parsePayload: parsePreviewJobPayload`, `log: logGenerationPipelineEvent`;
    then `await consumer.start()`. `stopPreviewJobConsumer` →
    `consumer?.stop()`.
13. `docs/learn/08-preview-manager.md` (new) — learning note.

## Edge cases

- **E1** Two ensure jobs for one project at the same time → the second gets
  `PreviewLockBusyError` and retries; only one sandbox exists (R5, R8).
- **E2** An ensure job for revision 3 arrives after HEAD moved to 5 → revision 5
  is applied (R6).
- **E3** The session's sandbox was killed by E2B or by hand → state `missing` →
  session stopped, new sandbox created (R8).
- **E4** The sandbox is paused because the user left → resumed with `connect`,
  dev server restarted, files of any newer HEAD applied (R8, R12).
- **E5** `bun install` exits non-zero (bad package name) → output becomes part
  of the error text, probe still runs, repair can fix `package.json` (R11, R14).
- **E6** Dev server never answers → `down` → session `failed`, `preview_failed`
  (R15).
- **E7** Repair attempt 3 when the limit is 2 → `willRepair: false`, log
  `repair_skipped limit` (R14).
- **E8** The user started an edit while the preview of the previous revision
  failed → `createRepairTurn` returns `null` → `willRepair: false`, reason
  `turn_active` (R14).
- **E9** Out-of-memory / `SIGKILL` in stderr → unfixable → no repair turn (R14).
- **E10** Tech stack `react-native` → unsupported, no sandbox (R7).
- **E11** `Sandbox.create` throws (quota exceeded) → session failed,
  `preview_failed`, no retry (R17).
- **E12** The lock TTL expires during a slow install and another worker takes
  over → `PreviewLockLostError` before the final write; the other worker's
  result wins (R16).
- **E13** A previous worker crashed after inserting a `creating` session without
  a sandbox → after the lock TTL the row is failed and replaced (R8).
- **E14** A revision contains `../../etc/passwd` → path skipped, nothing written
  outside the app directory (R10).
- **E15** No `code_generation` row for the project (edit-only projects created
  later) → legacy mirror does nothing (R19).
- **E16** A processor throws in the middle (S3 unavailable) → lock still
  released, queue retries (R20).
- **E17** Stop job for a project without an active session → no error, nothing
  published except the log (R18).

## Test plan

TDD order: pure helpers → gateway mapping → processors with fakes → consumer
wiring → Postgres.

- **TP01** (R10, E14) Previous revision `{a: 1, b: 2}` and target
  `{a: 1, b: 3, c: 4}` with an unsafe path → writes `b` and `c` under the app
  directory, deletes nothing, skips the unsafe path ·
  `apps/code-generation-worker/src/features/preview/preview-file-sync.test.ts`
- **TP02** (R10) A file removed in the target revision is listed for deletion;
  with no previous revision every file is written ·
  `apps/code-generation-worker/src/features/preview/preview-file-sync.test.ts`
- **TP03** (R11) Package.json sha256 is stable for the same content and `null`
  without a package.json ·
  `apps/code-generation-worker/src/features/preview/preview-file-sync.test.ts`
- **TP04** (R1) Creating a sandbox through a fake SDK class passes
  `lifecycle.onTimeout = 'pause'`, the secure flag, metadata and timeout, and
  returns the id ·
  `apps/code-generation-worker/src/features/preview/e2b-sandbox-gateway.test.ts`
- **TP05** (R2) The fake SDK throwing `SandboxNotFoundError` makes state,
  connect, extend, pause and kill answer `missing` ·
  `apps/code-generation-worker/src/features/preview/e2b-sandbox-gateway.test.ts`
- **TP06** (R2) A command failing with a `CommandExitError`-shaped error returns
  its exit code and output instead of throwing, and a rejecting background
  command does not reject the caller ·
  `apps/code-generation-worker/src/features/preview/e2b-sandbox-gateway.test.ts`
- **TP07** (R12) Restarting the dev server kills the old one, starts the
  template start command with the Vite allowed-host env, keeps only the last 6
  000 stderr characters and publishes at most 50 stderr stage logs ·
  `apps/code-generation-worker/src/features/preview/dev-server-controller.test.ts`
- **TP08** (R12) Probe output `HEALTHY` / `UP` / `DOWN` maps to the three
  verdicts ·
  `apps/code-generation-worker/src/features/preview/dev-server-controller.test.ts`
- **TP09** (R5, E1) A second ensure while the lock is held throws
  `PreviewLockBusyError` and creates no sandbox ·
  `apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts`
- **TP10** (R6, E2) An ensure job for an old revision applies the project's HEAD
  files ·
  `apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts`
- **TP11** (R7, E10) A react-native project publishes `preview_failed` with the
  unsupported message and creates no sandbox ·
  `apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts`
- **TP12** (R8) A running sandbox is reused without creating a new one and only
  changed files are written ·
  `apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts`
- **TP13** (R8, E4) A paused sandbox is resumed, the "Resuming your paused
  preview." status is published, and the dev server is restarted ·
  `apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts`
- **TP14** (R8, E3) A missing sandbox marks the old session stopped and creates
  exactly one new sandbox ·
  `apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts`
- **TP15** (R8, E13) A stale `creating` session without a sandbox older than the
  lock TTL is failed and replaced ·
  `apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts`
- **TP16** (R9) A warm ensure creates the sandbox, leaves the session
  `creating`, writes no files and runs no commands ·
  `apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts`
- **TP17** (R11, R12) Same package.json as the session → no install and no
  dev-server restart for a ready session; changed package.json → install then
  restart ·
  `apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts`
- **TP18** (R13) A healthy probe marks the session ready with `https://<host>`,
  sets build status passing and publishes `preview_ready` ·
  `apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts`
- **TP19** (R14) An unhealthy preview triggered by an edit turn creates repair
  turn attempt 1, enqueues a `codegen.repair` job with that turn's job id and
  publishes `willRepair: true` ·
  `apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts`
- **TP20** (R14, E7) A failing preview triggered by repair attempt 2 with limit
  2 creates no repair turn and publishes `willRepair: false` ·
  `apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts`
- **TP21** (R14, E8, E9) An unfixable OOM error, or an active user turn blocking
  the repair turn, ends with `willRepair: false` and build status failing ·
  `apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts`
- **TP22** (R15, E6) Verdict `up` leaves the session ready with the URL; verdict
  `down` marks it failed with the stderr text ·
  `apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts`
- **TP23** (R16, E12) When the ticker fires and the lock cannot be extended, the
  job throws `PreviewLockLostError` and does not mark the session ready ·
  `apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts`
- **TP24** (R16) Each ticker tick extends the sandbox timeout and the job lease
  ·
  `apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts`
- **TP25** (R17, E11) A gateway that fails on create leaves the session failed,
  publishes `preview_failed` and the legacy `sandbox_error`, and the job
  resolves ·
  `apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts`
- **TP26** (R20, E16) A revision store that throws makes the job reject and the
  lock is free afterwards ·
  `apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts`
- **TP27** (R18, E17) A stop job kills the sandbox, marks the session stopped
  and publishes `preview_status stopped`; with no active session it resolves
  quietly ·
  `apps/code-generation-worker/src/features/preview/preview-stop-job-processor.test.ts`
- **TP28** (R19, E15) With a code_generation row the mirror updates its sandbox
  columns and publishes `sandbox_status` then `sandbox_ready` with that row's
  ids; without a row nothing happens ·
  `apps/code-generation-worker/src/features/preview/legacy-codegen-preview-mirror.test.ts`
- **TP29** (R3) The router sends ensure and stop payloads to their processors
  and rejects an unknown kind with `PermanentJobFailure` ·
  `apps/code-generation-worker/src/features/preview/preview-job-consumer.test.ts`
- **TP30** (R4) The dead-letter handler marks the active session failed and
  publishes `preview_failed` with `willRepair: false`; a `null` envelope only
  logs ·
  `apps/code-generation-worker/src/features/preview/preview-job-consumer.test.ts`
- **TP31** (R8) Inserting a second creating session while one is active returns
  the existing row, and the status writes only move active rows (skips without
  Postgres) ·
  `apps/code-generation-worker/src/features/preview/preview-session-repository.integration.test.ts`
- **TP32** (R2, R11) A command the SDK aborts with a non-`CommandExitError`
  error (timeout) resolves with a non-zero exit code instead of throwing ·
  `apps/code-generation-worker/src/features/preview/e2b-sandbox-gateway.test.ts`
- **TP33** (R15, E6) A probe command that throws (E2B timeout before `DOWN` is
  printed) gives verdict `down` ·
  `apps/code-generation-worker/src/features/preview/dev-server-controller.test.ts`
- **TP34** (R10) Previous paths are sanitised like target paths: an unchanged
  `./src/App.tsx` is neither written nor deleted, and an unsafe previous path is
  never listed for deletion ·
  `apps/code-generation-worker/src/features/preview/preview-file-sync.test.ts`
- **TP35** (R11, E5) An install that exits non-zero does not record the new
  package.json sha256, so the next ensure with the same package.json installs
  again ·
  `apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts`
- **TP36** (R16) The interval timer keeps ticking after a task throws, never
  overlaps a slow task, and stops on `stop()` ·
  `apps/code-generation-worker/src/features/preview/job-keepalive-ticker.test.ts`
- **TP37** (R16, R14) A lock lost before the unhealthy report creates no repair
  turn, enqueues nothing, leaves build status untouched and throws
  `PreviewLockLostError` ·
  `apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts`
- **TP38** (R8) A sandbox reported `paused` that is `missing` on connect marks
  the old session stopped and creates exactly one new sandbox ·
  `apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.test.ts`
- **TP39** (R20) A stop job whose kill throws a non-missing error rejects,
  leaves the session active and frees the lock ·
  `apps/code-generation-worker/src/features/preview/preview-stop-job-processor.test.ts`
- **TP40** (R12, R2) A stderr publisher that rejects causes no unhandled
  rejection; the tail and the 50-event cap still hold ·
  `apps/code-generation-worker/src/features/preview/dev-server-controller.test.ts`

## Out of scope

- Keep-alive while the user is present, idle pause and 24 h kill — spec 09.
- Heartbeat and ensure HTTP endpoints — spec 12 (backend) and spec 09 (legacy
  control server).
- Creating the repair edit itself — spec 07 consumes `codegen.repair`.
- Git inside the sandbox, background `next build` / typecheck, screenshots, a
  preview proxy domain — later work (architecture doc § Diff-based updates, §
  Security).
- Deleting `sandbox-preview-runner.ts` and moving `errors.ts` — spec 99.

## Open questions

- **Q1** Does `secure: true` keep the public preview URL loading in the browser?
  — default: keep `E2B_SECURE=true`; verify manually by opening the `previewUrl`
  of a ready session in a private window; if it answers 401/403, set
  `E2B_SECURE=false` in the environment and record it in `decisions.md` —
  blocks: R1 (configuration only).
- **Q2** Should a paused sandbox restart the dev server on resume, or trust that
  E2B kept the process alive? — default: restart (safe, a few seconds) — blocks:
  nothing.
- **Q3** A worker that crashes between `createSandbox` and
  `setPreviewSessionSandboxId` leaves a live sandbox no row points at;
  `SandboxGateway` cannot list sandboxes by metadata, so step 7 cannot kill it.
  Add `listSandboxIdsByMetadata` to the gateway, or accept the leak until the
  E2B idle timeout? — default: accept (sandbox pauses on idle timeout) — blocks:
  nothing in this spec (from edge-case-finder, no R-id).
- **Q4** `triggeredByTurnId` names a turn that no longer exists (`findTurnById`
  → `null`) — default: treat as `no_trigger`, `willRepair: false` — blocks:
  nothing (no R-id; untested until decided).
- **Q5** Archived project with an active session, and HEAD `null` outside warm
  mode (steps 3–4) have no R-id or TP: should an archived project also stop its
  sandbox? — default: steps 3–4 as written, no extra stop — blocks: nothing.
- **Q6** Shape of `InMemoryPreviewSessionRepository` (Changes step 8) — tests
  assume a no-argument constructor, a mutable `sessions: PreviewSessionRecord[]`
  used for seeding, and
  `revisionBuildStatuses: Map<string, 'passing' | 'failing'>`; legacy row
  seeding is done by a test subclass — default: build it that way — blocks:
  nothing.

## Verification

```
bun test apps/code-generation-worker/src/features/preview
bunx turbo run check-types --filter=code-generation-worker
docker compose up -d postgres redis && bun test apps/code-generation-worker/src/features/preview/preview-session-repository.integration.test.ts
bash .claude/scripts/repo-checks.sh .claude/worktrees/001-architecture-revamp-08 <base-sha>
```

Full verify from `.claude/CLAUDE.md` § Verify before merge (Bun services have no
lint script; say so in the report). Manual check after all of wave 1 is merged:
open a project, see `preview_ready`; reload three times and confirm in the E2B
dashboard that only one sandbox exists for the project.

## How to write the code (beginner-friendly rules for this spec)

Follow `../coding-style.md`. Write it like a first-year student's first project
that a stranger must understand:

- `processEnsureJob` reads like a recipe: a list of calls to well-named private
  methods (`acquireProjectPreviewLockOrThrow`,
  `reuseResumeOrDiscardActiveSession`, `createSandboxForProject`,
  `applyRevisionFilesToSandbox`, `installDependenciesWhenPackageJsonChanged`,
  `restartDevServerWhenNeeded`, `reportHealthyPreview`,
  `reportUnhealthyPreviewAndMaybeRepair`), each with a `// Step N:` comment
  saying why it exists.
- Keep the "what does the job know so far" in one small plain object
  (`EnsureJobProgress` with `session`, `sandboxId`, `wasSandboxJustStarted`,
  `didInstall`, `installOutput`) instead of many loose variables.
- Every E2B call goes through `SandboxGateway`; no `e2b` import outside
  `e2b-sandbox-gateway.ts`.
- No nested ternaries, no clever `reduce`; `for…of` loops for files.
- Every `catch` either rethrows, or logs with a stage name and a comment saying
  why continuing is safe.

## Learning note

Write `docs/learn/08-preview-manager.md`: why the sandbox is "a disposable copy
of HEAD", a picture of the decision tree (running → reuse, paused → resume,
missing → create, one per project), what a distributed lock is and why the DB
unique index backs it up, how "only write changed files + install on
package.json change" makes edits fast, and how a failed preview turns into a
repair turn with a limit.
