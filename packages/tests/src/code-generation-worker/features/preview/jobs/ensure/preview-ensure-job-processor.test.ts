/**
 * Spec 08 (001-architecture-revamp) TP09–TP26, TP35, TP37, TP38: one `preview.ensure` job,
 * end to end against the spec 00 fakes. Every assertion reads what a caller can see: the
 * preview session rows, revision build statuses, the sandbox's files and processes, published
 * project and legacy events, repair turns and enqueued codegen jobs, and the project lock.
 */
/**
 * Spec 08 (001-architecture-revamp) TP09–TP26, TP35, TP37, TP38: one `preview.ensure` job,
 * end to end against the spec 00 fakes. Every assertion reads what a caller can see: the
 * preview session rows, revision build statuses, the sandbox's files and processes, published
 * project and legacy events, repair turns and enqueued codegen jobs, and the project lock.
 */
import { createHash } from 'node:crypto';

import { describe, expect, test } from 'bun:test';
import { PreviewEnsureJobProcessor } from 'code-generation-worker/src/features/preview/jobs/ensure/preview-ensure-job-processor.ts';
import {
  PreviewLockBusyError,
  PreviewLockLostError,
} from 'code-generation-worker/src/features/preview/locking/preview-errors.ts';

import { RevisionNotFoundError } from '@repo/project-revisions';
import { CODEGEN_PREVIEW_TEMPLATES } from '@repo/utils/constants/generation/codegen';
import {
  PREVIEW_JOB_KEEPALIVE_INTERVAL_MS,
  PREVIEW_UNSUPPORTED_STACK_MESSAGE,
} from '@repo/utils/constants/generation/preview';

import { InMemoryRevisionStore } from '../../../../../project-revisions/testing/index';
import {
  APP_DIRECTORY,
  BASE_FILES,
  PROJECT_ID,
  TEST_CONFIGURATION,
  THREAD_ID,
  USER_ID,
  activeSession,
  commitRevision,
  createPreviewTestWorld,
  ensurePayload,
  eventsOfType,
  previewLockKey,
  seedProject,
  seedSession,
  seedTurn,
  type PreviewTestWorld,
} from '../../__fixtures__/preview-test-world';

const viteTemplate = CODEGEN_PREVIEW_TEMPLATES.reactjs;

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

function runEnsure(world: PreviewTestWorld, payload = ensurePayload()) {
  const processor = new PreviewEnsureJobProcessor(world.dependencies);
  return processor.processEnsureJob(payload, world.context);
}

async function lockIsFree(world: PreviewTestWorld): Promise<boolean> {
  const handle = await world.lockProvider.acquireLock({
    lockKey: previewLockKey(),
    ttlMs: TEST_CONFIGURATION.previewLockTtlMs,
  });
  await handle?.release();
  return handle !== null;
}

/** Another worker grabs the lock after ours expired, then our keep-alive tick runs. */
async function loseLockAndTick(world: PreviewTestWorld): Promise<void> {
  world.clock.advanceByMilliseconds(TEST_CONFIGURATION.previewLockTtlMs + 1);
  await world.lockProvider.acquireLock({
    lockKey: previewLockKey(),
    ttlMs: TEST_CONFIGURATION.previewLockTtlMs,
  });
  await world.timer.fire();
}

/** A project with one committed revision, a ready session showing it, and a running sandbox holding its files. */
async function seedReadyPreview(
  world: PreviewTestWorld,
  options: { sandboxState?: 'running' | 'paused' } = {}
) {
  seedProject(world);
  const revisionId = await commitRevision(world, BASE_FILES);
  const sandboxFiles: Record<string, string> = {};
  for (const [path, content] of Object.entries(BASE_FILES)) {
    sandboxFiles[`${APP_DIRECTORY}/${path}`] = content;
  }
  world.sandboxGateway.seedSandbox(
    'sandbox-existing',
    options.sandboxState ?? 'running',
    sandboxFiles
  );
  const session = seedSession(world, {
    status: options.sandboxState === 'paused' ? 'paused' : 'ready',
    sandboxId: 'sandbox-existing',
    revisionId,
    previewUrl: 'https://3000-sandbox-existing.sandbox.test',
    port: 3000,
    packageJsonSha256: sha256(BASE_FILES['package.json']),
    readyAt: world.clock.now(),
  });
  return { revisionId, session };
}

describe('PreviewEnsureJobProcessor — project lock', () => {
  test('TP09 a second ensure while another worker holds the lock throws PreviewLockBusyError and creates no sandbox', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);
    await world.lockProvider.acquireLock({
      lockKey: previewLockKey(),
      ttlMs: TEST_CONFIGURATION.previewLockTtlMs,
    });

    await expect(runEnsure(world, ensurePayload({ revisionId }))).rejects.toBeInstanceOf(
      PreviewLockBusyError
    );
    expect(world.sandboxGateway.createdSandboxIds).toEqual([]);
    expect(world.sessionRepository.sessions).toEqual([]);
  });

  test('TP26 a revision store that throws makes the job reject and leaves the lock free', async () => {
    const world = createPreviewTestWorld();
    class UnavailableRevisionStore extends InMemoryRevisionStore {
      override async loadRevisionFiles(): Promise<never> {
        throw new Error('S3 is unavailable');
      }
    }
    const brokenStore = new UnavailableRevisionStore();
    world.dependencies.revisionStore = brokenStore;
    seedProject(world, { headRevisionId: 'rev-head' });

    await expect(runEnsure(world, ensurePayload({ revisionId: 'rev-head' }))).rejects.toThrow(
      'S3 is unavailable'
    );
    expect(await lockIsFree(world)).toBe(true);
    expect(world.timer.isStopped).toBe(true);
  });
});

describe('PreviewEnsureJobProcessor — choosing what to show', () => {
  test('TP10 an ensure job for an old revision applies the project HEAD files', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    const oldRevisionId = await commitRevision(world, BASE_FILES);
    const headRevisionId = await commitRevision(world, {
      ...BASE_FILES,
      'src/App.tsx': 'export default function App() { return <h1>Five</h1>; }',
    });

    await runEnsure(world, ensurePayload({ revisionId: oldRevisionId }));

    const sandboxId = world.sandboxGateway.createdSandboxIds[0]!;
    expect(world.sandboxGateway.readFile(sandboxId, `${APP_DIRECTORY}/src/App.tsx`)).toBe(
      'export default function App() { return <h1>Five</h1>; }'
    );
    expect(activeSession(world)?.revisionId).toBe(headRevisionId);
    expect(eventsOfType(world, 'preview_ready')[0]?.revisionId).toBe(headRevisionId);
  });

  test('TP11 a react-native project publishes preview_failed with the unsupported message and creates no sandbox', async () => {
    const world = createPreviewTestWorld();
    world.sessionRepository.codeGenerationRow = { id: 'cg-1', jobId: 'job-cg-1', planId: 'plan-1' };
    seedProject(world, { techStack: 'react-native' });
    const revisionId = await commitRevision(world, { 'App.tsx': 'native' }, 'react-native');

    await runEnsure(world, ensurePayload({ revisionId }));

    expect(world.sandboxGateway.createdSandboxIds).toEqual([]);
    expect(eventsOfType(world, 'preview_failed')).toEqual([
      expect.objectContaining({
        projectId: PROJECT_ID,
        message: PREVIEW_UNSUPPORTED_STACK_MESSAGE,
        willRepair: false,
      }),
    ]);
    expect(world.legacyEvents).toContainEqual(
      expect.objectContaining({ type: 'sandbox_status', status: 'unsupported' })
    );
  });
});

describe('PreviewEnsureJobProcessor — one sandbox per project', () => {
  test('TP12 a running sandbox is reused and only the changed file is written', async () => {
    const world = createPreviewTestWorld();
    await seedReadyPreview(world);
    const headRevisionId = await commitRevision(world, {
      ...BASE_FILES,
      'src/App.tsx': 'export default function App() { return <h1>Two</h1>; }',
    });

    await runEnsure(world, ensurePayload({ revisionId: headRevisionId }));

    expect(world.sandboxGateway.createdSandboxIds).toEqual([]);
    expect(world.sandboxGateway.writtenPaths).toEqual([`${APP_DIRECTORY}/src/App.tsx`]);
    expect(world.sandboxGateway.readFile('sandbox-existing', `${APP_DIRECTORY}/src/App.tsx`)).toBe(
      'export default function App() { return <h1>Two</h1>; }'
    );
    expect(eventsOfType(world, 'preview_status')).toContainEqual(
      expect.objectContaining({ status: 'applying', message: 'Updating 1 files in the preview.' })
    );
    expect(activeSession(world)).toMatchObject({
      sandboxId: 'sandbox-existing',
      status: 'ready',
      revisionId: headRevisionId,
    });
  });

  test('TP13 a paused sandbox is resumed with the "Resuming" status and the dev server is restarted', async () => {
    const world = createPreviewTestWorld();
    const { revisionId } = await seedReadyPreview(world, { sandboxState: 'paused' });

    await runEnsure(world, ensurePayload({ revisionId }));

    expect(world.sandboxGateway.createdSandboxIds).toEqual([]);
    expect(await world.sandboxGateway.getSandboxState('sandbox-existing')).toBe('running');
    expect(eventsOfType(world, 'preview_status')).toContainEqual(
      expect.objectContaining({ status: 'starting', message: 'Resuming your paused preview.' })
    );
    expect(world.sandboxGateway.startedProcesses.map((process) => process.command)).toEqual([
      viteTemplate.startCommand,
    ]);
    expect(activeSession(world)).toMatchObject({ sandboxId: 'sandbox-existing', status: 'ready' });
  });

  test('TP14 a missing sandbox marks the old session stopped and creates exactly one new sandbox', async () => {
    const world = createPreviewTestWorld();
    const { revisionId, session } = await seedReadyPreview(world);
    world.sandboxGateway.markSandboxMissing('sandbox-existing');

    await runEnsure(world, ensurePayload({ revisionId }));

    const oldSession = world.sessionRepository.sessions.find((row) => row.id === session.id);
    expect(oldSession?.status).toBe('stopped');
    expect(world.sandboxGateway.createdSandboxIds).toHaveLength(1);
    expect(activeSession(world)).toMatchObject({
      sandboxId: world.sandboxGateway.createdSandboxIds[0],
      status: 'ready',
    });
    expect(world.sandboxGateway.sandboxes.size).toBe(1);
  });

  test('TP38 a sandbox reported paused but missing on connect marks the old session stopped and creates one new sandbox', async () => {
    const world = createPreviewTestWorld();
    const { revisionId, session } = await seedReadyPreview(world, { sandboxState: 'paused' });
    world.sandboxGateway.vanishOnConnect('sandbox-existing');

    await runEnsure(world, ensurePayload({ revisionId }));

    const statusMessages = eventsOfType(world, 'preview_status').map((event) => event.message);
    expect(statusMessages.indexOf('Resuming your paused preview.')).toBeGreaterThanOrEqual(0);
    expect(statusMessages.indexOf('Creating a preview sandbox.')).toBeGreaterThan(
      statusMessages.indexOf('Resuming your paused preview.')
    );
    expect(world.sessionRepository.sessions.find((row) => row.id === session.id)?.status).toBe(
      'stopped'
    );
    expect(world.sandboxGateway.createdSandboxIds).toHaveLength(1);
    expect(activeSession(world)?.sandboxId).toBe(world.sandboxGateway.createdSandboxIds[0]);
  });

  test('TP15 a creating session without a sandbox older than the lock TTL is failed and replaced', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);
    const staleStartedAt = new Date(
      world.clock.now().getTime() - TEST_CONFIGURATION.previewLockTtlMs - 1
    );
    const stale = seedSession(world, {
      status: 'creating',
      sandboxId: null,
      startedAt: staleStartedAt,
    });

    await runEnsure(world, ensurePayload({ revisionId }));

    const staleAfter = world.sessionRepository.sessions.find((row) => row.id === stale.id);
    expect(staleAfter).toMatchObject({
      status: 'failed',
      errorMessage: 'The previous preview attempt did not finish.',
    });
    expect(world.sandboxGateway.createdSandboxIds).toHaveLength(1);
    expect(activeSession(world)).toMatchObject({
      sandboxId: world.sandboxGateway.createdSandboxIds[0],
      status: 'ready',
    });
    expect(activeSession(world)?.id).not.toBe(stale.id);
  });

  test('TP16 a warm ensure creates the sandbox, leaves the session creating, writes no files and runs no commands', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    await commitRevision(world, BASE_FILES);

    await runEnsure(world, ensurePayload({ revisionId: null, reason: 'warm_for_create' }));

    expect(world.sandboxGateway.createdSandboxIds).toHaveLength(1);
    const sandboxId = world.sandboxGateway.createdSandboxIds[0]!;
    expect(activeSession(world)).toMatchObject({ status: 'creating', sandboxId });
    expect(world.sandboxGateway.listFiles(sandboxId)).toEqual([]);
    expect(world.sandboxGateway.ranCommands).toEqual([]);
    expect(world.sandboxGateway.startedProcesses).toEqual([]);
    expect(world.sandboxGateway.sandboxes.get(sandboxId)?.metadata).toEqual({
      app: 'unlovable',
      projectId: PROJECT_ID,
      sessionId: activeSession(world)!.id,
    });
  });
});

describe('PreviewEnsureJobProcessor — install and dev server only when needed', () => {
  test('TP17 the same package.json on a ready session skips install and does not restart the dev server', async () => {
    const world = createPreviewTestWorld();
    await seedReadyPreview(world);
    const headRevisionId = await commitRevision(world, {
      ...BASE_FILES,
      'src/App.tsx': 'export default function App() { return <h1>Two</h1>; }',
    });

    await runEnsure(world, ensurePayload({ revisionId: headRevisionId }));

    expect(world.sandboxGateway.commandsContaining(viteTemplate.installCommand)).toEqual([]);
    expect(world.sandboxGateway.startedProcesses).toEqual([]);
    expect(world.sandboxGateway.commandsContaining('curl')).toHaveLength(1);
  });

  test('TP17 a changed package.json installs with the install timeout, then restarts the dev server', async () => {
    const world = createPreviewTestWorld();
    await seedReadyPreview(world);
    const changedPackageJson = '{"name":"app","dependencies":{"react":"19.0.0","zod":"4.0.0"}}';
    const headRevisionId = await commitRevision(world, {
      ...BASE_FILES,
      'package.json': changedPackageJson,
    });

    await runEnsure(world, ensurePayload({ revisionId: headRevisionId }));

    const installs = world.sandboxGateway.commandsContaining(viteTemplate.installCommand);
    expect(installs).toHaveLength(1);
    expect(installs[0]).toMatchObject({
      cwd: viteTemplate.appDir,
      timeoutMs: TEST_CONFIGURATION.previewInstallTimeoutMs,
    });
    const timeline = world.sandboxGateway.timeline;
    expect(timeline.indexOf(`run:${viteTemplate.installCommand}`)).toBeLessThan(
      timeline.indexOf(`start:${viteTemplate.startCommand}`)
    );
    expect(eventsOfType(world, 'preview_status')).toContainEqual(
      expect.objectContaining({
        status: 'installing',
        message: 'Installing dependencies because package.json changed.',
      })
    );
    expect(activeSession(world)?.packageJsonSha256).toBe(sha256(changedPackageJson));
  });

  test('a changed vite.config.ts restarts the dev server once, before the probe, without an install', async () => {
    const world = createPreviewTestWorld();
    await seedReadyPreview(world);
    const headRevisionId = await commitRevision(world, {
      ...BASE_FILES,
      'vite.config.ts': 'export default { base: "/" };',
    });

    await runEnsure(world, ensurePayload({ revisionId: headRevisionId }));

    expect(world.sandboxGateway.commandsContaining(viteTemplate.installCommand)).toEqual([]);
    const timeline = world.sandboxGateway.timeline;
    const startIndex = timeline.indexOf(`start:${viteTemplate.startCommand}`);
    expect(startIndex).toBeGreaterThan(-1);
    expect(startIndex).toBeLessThan(timeline.findIndex((entry) => entry.includes('curl')));
    expect(world.sandboxGateway.startedProcesses).toHaveLength(1);
  });

  test('TP35 a failed install does not record the new package.json, so the next ensure installs again', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);
    world.sandboxGateway.scriptCommandResult(viteTemplate.installCommand, {
      exitCode: 1,
      stdout: '',
      stderr: 'error: GET https://registry.npmjs.org/react - 503',
    });

    await runEnsure(world, ensurePayload({ revisionId }));
    expect(activeSession(world)?.packageJsonSha256).not.toBe(sha256(BASE_FILES['package.json']));

    await runEnsure(world, ensurePayload({ revisionId }));
    expect(world.sandboxGateway.commandsContaining(viteTemplate.installCommand)).toHaveLength(2);
  });
});

describe('PreviewEnsureJobProcessor — reporting the probe result', () => {
  test('TP18 a healthy probe marks the session ready with https://<host>, build status passing and publishes preview_ready', async () => {
    const world = createPreviewTestWorld();
    world.sessionRepository.codeGenerationRow = { id: 'cg-1', jobId: 'job-cg-1', planId: 'plan-1' };
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);

    await runEnsure(world, ensurePayload({ revisionId }));

    const sandboxId = world.sandboxGateway.createdSandboxIds[0]!;
    const previewUrl = `https://3000-${sandboxId}.sandbox.test`;
    expect(activeSession(world)).toMatchObject({
      status: 'ready',
      revisionId,
      sandboxId,
      previewUrl,
      port: 3000,
      packageJsonSha256: sha256(BASE_FILES['package.json']),
    });
    expect(world.sessionRepository.revisionBuildStatuses.get(revisionId)).toBe('passing');
    expect(eventsOfType(world, 'preview_ready')).toEqual([
      expect.objectContaining({ projectId: PROJECT_ID, revisionId, sandboxId, previewUrl }),
    ]);
    expect(eventsOfType(world, 'preview_failed')).toEqual([]);
    expect(world.legacyEvents).toContainEqual(
      expect.objectContaining({ type: 'sandbox_ready', codeGenerationId: 'cg-1', previewUrl })
    );
  });

  test('a page that answers 200 but does not build is not passing and gets a repair with the build error', async () => {
    const world = createPreviewTestWorld();
    const buildError = 'Cannot apply unknown utility class `border-border`';
    world.sandboxGateway.scriptCommandResult('vite build', {
      exitCode: 1,
      stdout: buildError,
      stderr: '',
    });
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);
    const createTurn = seedTurn(world, { id: 'turn-create-1', kind: 'create', repairAttempt: 0 });

    await runEnsure(world, ensurePayload({ revisionId, triggeredByTurnId: createTurn.id }));

    expect(world.sessionRepository.revisionBuildStatuses.get(revisionId)).toBe('failing');
    expect(eventsOfType(world, 'preview_failed')).toEqual([
      expect.objectContaining({ willRepair: true }),
    ]);
    const repairJobs = JSON.stringify(world.codegenJobQueue);
    expect(repairJobs).toContain('Cannot apply unknown utility class');
  });

  test('TP19 an unhealthy preview after an edit turn creates repair turn 1, enqueues codegen.repair with its job id and publishes willRepair true', async () => {
    const world = createPreviewTestWorld({ probeOutput: 'DOWN\n' });
    world.sandboxGateway.stderrOnStart = ["SyntaxError: Unexpected token '<' in src/App.tsx:3"];
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);
    const editTurn = seedTurn(world, { id: 'turn-edit-1', kind: 'edit', repairAttempt: 0 });

    await runEnsure(world, ensurePayload({ revisionId, triggeredByTurnId: editTurn.id }));

    const repairTurns = [...world.turnRepository.turns.values()].filter(
      (turn) => turn.kind === 'repair'
    );
    expect(repairTurns).toHaveLength(1);
    expect(repairTurns[0]).toMatchObject({
      parentTurnId: editTurn.id,
      repairAttempt: 1,
      baseRevisionId: revisionId,
      status: 'queued',
    });
    expect(world.codegenJobQueue.enqueuedJobs).toHaveLength(1);
    const job = world.codegenJobQueue.enqueuedJobs[0]!;
    expect(job.jobId).toBe(repairTurns[0]!.jobId);
    expect(job.payload).toMatchObject({
      kind: 'codegen.repair',
      projectId: PROJECT_ID,
      threadId: THREAD_ID,
      turnId: repairTurns[0]!.id,
      parentTurnId: editTurn.id,
      userId: USER_ID,
      baseRevisionId: revisionId,
      repairAttempt: 1,
      techStack: 'reactjs',
    });
    expect(job.payload.kind === 'codegen.repair' && job.payload.errorText).toContain(
      "SyntaxError: Unexpected token '<'"
    );
    expect(eventsOfType(world, 'preview_failed')).toEqual([
      expect.objectContaining({ revisionId, willRepair: true }),
    ]);
    expect(world.sessionRepository.revisionBuildStatuses.get(revisionId)).toBe('failing');
  });

  test('TP20 a failing preview after repair attempt 2 with limit 2 creates no repair turn and publishes willRepair false', async () => {
    const world = createPreviewTestWorld({ probeOutput: 'DOWN\n' });
    world.sandboxGateway.stderrOnStart = ['TypeError: x is not a function'];
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);
    const repairTurn = seedTurn(world, {
      id: 'turn-repair-2',
      jobId: 'job-turn-repair-2',
      kind: 'repair',
      repairAttempt: 2,
      parentTurnId: 'turn-repair-1',
    });

    await runEnsure(world, ensurePayload({ revisionId, triggeredByTurnId: repairTurn.id }));

    expect([...world.turnRepository.turns.values()].map((turn) => turn.id)).toEqual([
      'turn-repair-2',
    ]);
    expect(world.codegenJobQueue.enqueuedJobs).toEqual([]);
    expect(eventsOfType(world, 'preview_failed')).toEqual([
      expect.objectContaining({ willRepair: false }),
    ]);
    expect(world.sessionRepository.revisionBuildStatuses.get(revisionId)).toBe('failing');
  });

  test('TP21 an unfixable out-of-memory error ends with willRepair false and build status failing', async () => {
    const world = createPreviewTestWorld({ probeOutput: 'DOWN\n' });
    world.sandboxGateway.stderrOnStart = [
      'FATAL ERROR: Reached heap limit - JavaScript heap out of memory',
    ];
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);
    const editTurn = seedTurn(world);

    await runEnsure(world, ensurePayload({ revisionId, triggeredByTurnId: editTurn.id }));

    expect(
      [...world.turnRepository.turns.values()].filter((turn) => turn.kind === 'repair')
    ).toEqual([]);
    expect(world.codegenJobQueue.enqueuedJobs).toEqual([]);
    expect(eventsOfType(world, 'preview_failed')).toEqual([
      expect.objectContaining({ willRepair: false }),
    ]);
    expect(world.sessionRepository.revisionBuildStatuses.get(revisionId)).toBe('failing');
  });

  test('TP21 an active user turn blocking the repair turn ends with willRepair false and build status failing', async () => {
    const world = createPreviewTestWorld({ probeOutput: 'DOWN\n' });
    world.sandboxGateway.stderrOnStart = ['TypeError: x is not a function'];
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);
    const editTurn = seedTurn(world);
    seedTurn(world, {
      id: 'turn-user-next',
      jobId: 'job-turn-user-next',
      kind: 'edit',
      status: 'queued',
      completedAt: null,
    });

    await runEnsure(world, ensurePayload({ revisionId, triggeredByTurnId: editTurn.id }));

    expect(
      [...world.turnRepository.turns.values()].filter((turn) => turn.kind === 'repair')
    ).toEqual([]);
    expect(world.codegenJobQueue.enqueuedJobs).toEqual([]);
    expect(eventsOfType(world, 'preview_failed')).toEqual([
      expect.objectContaining({ willRepair: false }),
    ]);
    expect(world.sessionRepository.revisionBuildStatuses.get(revisionId)).toBe('failing');
  });

  test('TP22 verdict up leaves the session ready with the URL so the error overlay is visible', async () => {
    const world = createPreviewTestWorld({ probeOutput: 'UP\n' });
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);

    await runEnsure(world, ensurePayload({ revisionId }));

    const sandboxId = world.sandboxGateway.createdSandboxIds[0]!;
    expect(activeSession(world)).toMatchObject({
      status: 'ready',
      previewUrl: `https://3000-${sandboxId}.sandbox.test`,
    });
    const types = world.projectEvents
      .map((event) => event.type)
      .filter((type) => type === 'preview_ready' || type === 'preview_failed');
    expect(types).toEqual(['preview_ready', 'preview_failed']);
    expect(world.sessionRepository.revisionBuildStatuses.get(revisionId)).toBe('failing');
  });

  test('TP22 verdict down marks the session failed with the stderr text', async () => {
    const world = createPreviewTestWorld({ probeOutput: 'DOWN\n' });
    world.sandboxGateway.stderrOnStart = ['Error: Cannot find module ./Header'];
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);

    await runEnsure(world, ensurePayload({ revisionId }));

    const failed = world.sessionRepository.sessions.find((row) => row.status === 'failed');
    expect(failed?.errorMessage).toContain('Error: Cannot find module ./Header');
    expect(activeSession(world)).toBeUndefined();
    expect(eventsOfType(world, 'preview_ready')).toEqual([]);
    expect(eventsOfType(world, 'preview_failed')).toEqual([
      expect.objectContaining({ revisionId, willRepair: false }),
    ]);
  });
});

describe('PreviewEnsureJobProcessor — keep-alive and lock loss', () => {
  test('TP23 when the lock cannot be extended mid-install the job throws PreviewLockLostError and does not mark the session ready', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);
    world.sandboxGateway.beforeCommand(viteTemplate.installCommand, () => loseLockAndTick(world));

    await expect(runEnsure(world, ensurePayload({ revisionId }))).rejects.toBeInstanceOf(
      PreviewLockLostError
    );
    expect(world.sessionRepository.sessions.some((row) => row.status === 'ready')).toBe(false);
    expect(eventsOfType(world, 'preview_ready')).toEqual([]);
    expect(await lockIsFree(world)).toBe(false);
  });

  test('TP24 each keep-alive tick extends the sandbox timeout, the job lease and the lock', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);
    let lockStillHeldAfterOriginalTtl = null as boolean | null;
    world.sandboxGateway.beforeCommand(viteTemplate.installCommand, async () => {
      world.clock.advanceByMilliseconds(TEST_CONFIGURATION.previewLockTtlMs - 1_000);
      await world.timer.fire();
      world.clock.advanceByMilliseconds(2_000);
      lockStillHeldAfterOriginalTtl = !(await lockIsFree(world));
    });

    await runEnsure(world, ensurePayload({ revisionId }));

    const sandboxId = world.sandboxGateway.createdSandboxIds[0]!;
    expect(world.timer.intervalMs).toBe(PREVIEW_JOB_KEEPALIVE_INTERVAL_MS);
    expect(world.leaseExtensions).toHaveLength(1);
    expect(world.sandboxGateway.extendedTimeouts).toContainEqual({
      sandboxId,
      timeoutMs: TEST_CONFIGURATION.previewSandboxIdleTimeoutMs,
    });
    expect(lockStillHeldAfterOriginalTtl).toBe(true);
    expect(world.timer.isStopped).toBe(true);
    expect(await lockIsFree(world)).toBe(true);
  });

  test('TP37 a lock lost before the unhealthy report creates no repair turn, enqueues nothing and leaves build status untouched', async () => {
    const world = createPreviewTestWorld({ probeOutput: 'DOWN\n' });
    world.sandboxGateway.stderrOnStart = ['TypeError: x is not a function'];
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);
    const editTurn = seedTurn(world);
    world.sandboxGateway.beforeCommand('curl', () => loseLockAndTick(world));

    await expect(
      runEnsure(world, ensurePayload({ revisionId, triggeredByTurnId: editTurn.id }))
    ).rejects.toBeInstanceOf(PreviewLockLostError);
    expect(
      [...world.turnRepository.turns.values()].filter((turn) => turn.kind === 'repair')
    ).toEqual([]);
    expect(world.codegenJobQueue.enqueuedJobs).toEqual([]);
    expect(world.sessionRepository.revisionBuildStatuses.has(revisionId)).toBe(false);
  });
});

describe('PreviewEnsureJobProcessor — E2B create failure', () => {
  test('TP25 a create failure leaves the session failed, publishes preview_failed and legacy sandbox_error, and the job resolves', async () => {
    const world = createPreviewTestWorld();
    world.sessionRepository.codeGenerationRow = { id: 'cg-1', jobId: null, planId: 'plan-1' };
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);
    world.sandboxGateway.failNextCreateWith(new Error('Sandbox quota exceeded for this team'));

    await runEnsure(world, ensurePayload({ revisionId }));

    expect(world.sessionRepository.sessions).toHaveLength(1);
    expect(world.sessionRepository.sessions[0]).toMatchObject({ status: 'failed' });
    expect(world.sessionRepository.sessions[0]?.errorMessage).toContain('Sandbox quota exceeded');
    expect(eventsOfType(world, 'preview_failed')).toEqual([
      expect.objectContaining({ willRepair: false }),
    ]);
    expect(world.legacyEvents).toContainEqual(
      expect.objectContaining({ type: 'sandbox_error', codeGenerationId: 'cg-1', jobId: '' })
    );
    expect(await lockIsFree(world)).toBe(true);
  });
});

// TP26 (R20, E16): a HEAD the revision store does not know is an error, not a silent pass; the lock is still freed.
test('TP26 a HEAD revision missing from storage rejects the job and frees the lock', async () => {
  const world = createPreviewTestWorld();
  seedProject(world, { headRevisionId: 'rev-not-stored' });

  await expect(
    runEnsure(world, ensurePayload({ revisionId: 'rev-not-stored' }))
  ).rejects.toBeInstanceOf(RevisionNotFoundError);
  expect(await lockIsFree(world)).toBe(true);
});

describe('PreviewEnsureJobProcessor HEAD that moved while the lock was held', () => {
  /** Later project reads see `newerHeadRevisionId`, as if a revision landed while the job ran. */
  function commitNewerHeadDuringTheJob(world: PreviewTestWorld, newerHeadRevisionId: string) {
    const readProject = world.turnRepository.findProjectById.bind(world.turnRepository);
    let reads = 0;
    world.turnRepository.findProjectById = async (projectId) => {
      reads += 1;
      const project = await readProject(projectId);
      return reads === 1 || !project
        ? project
        : { ...project, headRevisionId: newerHeadRevisionId };
    };
  }

  test('a job that showed an older revision queues an ensure for the newer HEAD', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    const shownRevisionId = await commitRevision(world, BASE_FILES);
    commitNewerHeadDuringTheJob(world, 'rev-newer');

    await runEnsure(world, ensurePayload({ revisionId: shownRevisionId }));

    expect(world.previewJobQueue.enqueuedJobs).toEqual([
      {
        jobId: `preview-ensure:${PROJECT_ID}:rev-newer:after:${shownRevisionId}`,
        payload: {
          kind: 'preview.ensure',
          projectId: PROJECT_ID,
          userId: USER_ID,
          revisionId: 'rev-newer',
          triggeredByTurnId: null,
          reason: 'revision_committed',
        },
        deduplicateForSeconds: 60,
      },
    ]);
  });

  test('a warm job queues an ensure for the first revision committed while it ran', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    commitNewerHeadDuringTheJob(world, 'rev-first');

    await runEnsure(world, ensurePayload({ revisionId: null, reason: 'warm_for_create' }));

    expect(world.previewJobQueue.enqueuedJobs.map((job) => job.jobId)).toEqual([
      `preview-ensure:${PROJECT_ID}:rev-first:after:warm`,
    ]);
  });

  test('a job that showed HEAD queues nothing more', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);

    await runEnsure(world, ensurePayload({ revisionId }));

    expect(world.previewJobQueue.enqueuedJobs).toEqual([]);
  });
});

describe('PreviewEnsureJobProcessor sandbox created but never attached', () => {
  test('a session the user stopped while its sandbox was being created gets no sandbox, and the new sandbox is killed', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);
    const createSandbox = world.sandboxGateway.createSandbox.bind(world.sandboxGateway);
    world.sandboxGateway.createSandbox = async (input) => {
      const created = await createSandbox(input);
      // The user's stop lands while E2B is still booting the sandbox.
      const session = await world.sessionRepository.findActivePreviewSessionForProject(PROJECT_ID);
      await world.sessionRepository.markPreviewSessionStopped({
        sessionId: session!.id,
        endedAt: world.clock.now(),
      });
      return created;
    };

    await runEnsure(world, ensurePayload({ revisionId }));

    const sandboxId = world.sandboxGateway.createdSandboxIds[0]!;
    expect(world.sandboxGateway.killedSandboxIds).toEqual([sandboxId]);
    expect(world.sessionRepository.sessions).toEqual([
      expect.objectContaining({ status: 'stopped', sandboxId: null }),
    ]);
    expect(await lockIsFree(world)).toBe(true);
  });

  test('a database error while saving the new sandbox id kills that sandbox and fails the job', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);
    world.sessionRepository.setPreviewSessionSandboxId = async () => {
      throw new Error('connection terminated');
    };

    await expect(runEnsure(world, ensurePayload({ revisionId }))).rejects.toThrow(
      'connection terminated'
    );

    const sandboxId = world.sandboxGateway.createdSandboxIds[0]!;
    expect(world.sandboxGateway.killedSandboxIds).toEqual([sandboxId]);
  });
});
