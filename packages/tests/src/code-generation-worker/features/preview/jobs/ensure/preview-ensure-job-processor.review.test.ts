/**
 * Spec 08 review (001-architecture-revamp) F4, F5, F7, F8, F9, F11, F12: ensure-job scenarios the
 * first test round missed. Same fakes as `preview-ensure-job-processor.test.ts`; every assertion
 * reads an outcome a caller can see (sessions, sandboxes, processes, events, repair jobs).
 */
/**
 * Spec 08 review (001-architecture-revamp) F4, F5, F7, F8, F9, F11, F12: ensure-job scenarios the
 * first test round missed. Same fakes as `preview-ensure-job-processor.test.ts`; every assertion
 * reads an outcome a caller can see (sessions, sandboxes, processes, events, repair jobs).
 */
import { createHash } from 'node:crypto';

import { describe, expect, test } from 'bun:test';
import { PreviewEnsureJobProcessor } from 'code-generation-worker/src/features/preview/jobs/ensure/preview-ensure-job-processor.ts';
import { PreviewLockLostError } from 'code-generation-worker/src/features/preview/locking/preview-errors.ts';

import { CODEGEN_PREVIEW_TEMPLATES } from '@repo/utils/constants/generation/codegen';

import {
  APP_DIRECTORY,
  BASE_FILES,
  PROJECT_ID,
  USER_ID,
  activeSession,
  commitRevision,
  createPreviewTestWorld,
  ensurePayload,
  eventsOfType,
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
  return new PreviewEnsureJobProcessor(world.dependencies).processEnsureJob(payload, world.context);
}

function repairTurns(world: PreviewTestWorld) {
  return [...world.turnRepository.turns.values()].filter((turn) => turn.kind === 'repair');
}

/** A ready, healthy preview of BASE_FILES in a running sandbox `sandbox-existing`. */
async function seedHealthyReadyPreview(world: PreviewTestWorld) {
  seedProject(world);
  const revisionId = await commitRevision(world, BASE_FILES);
  const sandboxFiles: Record<string, string> = {};
  for (const [path, content] of Object.entries(BASE_FILES)) {
    sandboxFiles[`${APP_DIRECTORY}/${path}`] = content;
  }
  world.sandboxGateway.seedSandbox('sandbox-existing', 'running', sandboxFiles);
  seedSession(world, {
    status: 'ready',
    sandboxId: 'sandbox-existing',
    revisionId,
    previewUrl: 'https://3000-sandbox-existing.sandbox.test',
    port: 3000,
    packageJsonSha256: sha256(BASE_FILES['package.json']),
    readyAt: world.clock.now(),
  });
  return revisionId;
}

describe('PreviewEnsureJobProcessor review — one sandbox per project (F4)', () => {
  test('a down preview kills its sandbox, so the next ensure leaves exactly one live sandbox', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);
    let probeStdout = 'DOWN\n';
    const runCommand = world.sandboxGateway.runCommand.bind(world.sandboxGateway);
    world.sandboxGateway.runCommand = async (sandboxId, input) => {
      const result = await runCommand(sandboxId, input);
      return input.command.includes('curl') ? { ...result, stdout: probeStdout } : result;
    };

    await runEnsure(world, ensurePayload({ revisionId }));
    probeStdout = 'HEALTHY\n';
    await runEnsure(world, ensurePayload({ revisionId }));

    expect(world.sandboxGateway.createdSandboxIds).toHaveLength(2);
    expect([...world.sandboxGateway.sandboxes.keys()]).toEqual([
      world.sandboxGateway.createdSandboxIds[1]!,
    ]);
  });

  test('a kill that fails on a down preview still marks the session failed', async () => {
    const world = createPreviewTestWorld({ probeOutput: 'DOWN\n' });
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);
    world.sandboxGateway.failKillsWith(new Error('E2B is unavailable'));

    await runEnsure(world, ensurePayload({ revisionId }));

    expect(activeSession(world)).toBeUndefined();
    expect(world.sessionRepository.sessions[0]?.status).toBe('failed');
    expect(eventsOfType(world, 'preview_failed')).toHaveLength(1);
  });
});

describe('PreviewEnsureJobProcessor review — keep-alive (F5)', () => {
  test('a lock extend that throws counts as a lost lock, and the lease and sandbox timeout are still extended', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);
    const acquireLock = world.lockProvider.acquireLock.bind(world.lockProvider);
    world.lockProvider.acquireLock = async (input) => {
      const handle = await acquireLock(input);
      if (!handle) return null;
      return {
        ...handle,
        extend: async () => {
          throw new Error('Redis timed out');
        },
      };
    };
    world.sandboxGateway.beforeCommand(viteTemplate.installCommand, () => world.timer.fire());

    await expect(runEnsure(world, ensurePayload({ revisionId }))).rejects.toBeInstanceOf(
      PreviewLockLostError
    );
    expect(world.leaseExtensions).toHaveLength(1);
    expect(world.sandboxGateway.extendedTimeouts.map((entry) => entry.sandboxId)).toEqual([
      world.sandboxGateway.createdSandboxIds[0]!,
    ]);
    expect(world.sessionRepository.sessions.some((row) => row.status === 'ready')).toBe(false);
  });
});

describe('PreviewEnsureJobProcessor review — restart and stderr (F7, F8)', () => {
  test('a previous up verdict makes the next ensure restart the dev server before probing', async () => {
    const world = createPreviewTestWorld({ probeOutput: 'UP\n' });
    seedProject(world);
    const firstRevisionId = await commitRevision(world, BASE_FILES);
    await runEnsure(world, ensurePayload({ revisionId: firstRevisionId }));
    const timelineLengthAfterFirstJob = world.sandboxGateway.timeline.length;

    const secondRevisionId = await commitRevision(world, {
      ...BASE_FILES,
      'src/App.tsx': 'export default function App() { return <h1>Fixed</h1>; }',
    });
    await runEnsure(world, ensurePayload({ revisionId: secondRevisionId }));

    const secondJobTimeline = world.sandboxGateway.timeline.slice(timelineLengthAfterFirstJob);
    const firstStart = secondJobTimeline.findIndex((line) => line.startsWith('start:'));
    const firstProbe = secondJobTimeline.findIndex(
      (line) => line.startsWith('run:') && line.includes('curl')
    );
    expect(firstStart).toBeGreaterThanOrEqual(0);
    expect(firstStart).toBeLessThan(firstProbe);
    expect(secondJobTimeline.filter((line) => line.includes('curl'))).toHaveLength(1);
  });

  test('an edit that breaks a reused healthy preview restarts once so the repair gets the server error', async () => {
    const world = createPreviewTestWorld({ probeOutput: 'DOWN\n' });
    world.sandboxGateway.stderrOnStart = ['Error: Cannot find module ./Header'];
    await seedHealthyReadyPreview(world);
    const headRevisionId = await commitRevision(world, {
      ...BASE_FILES,
      'src/App.tsx': 'import Header from "./Header"; export default Header;',
    });
    const editTurn = seedTurn(world, { resultRevisionId: headRevisionId });

    await runEnsure(
      world,
      ensurePayload({ revisionId: headRevisionId, triggeredByTurnId: editTurn.id })
    );

    expect(world.sandboxGateway.startedProcesses).toHaveLength(1);
    expect(world.codegenJobQueue.enqueuedJobs).toHaveLength(1);
    const payload = world.codegenJobQueue.enqueuedJobs[0]!.payload;
    expect(payload.kind === 'codegen.repair' && payload.errorText).toContain(
      'Error: Cannot find module ./Header'
    );
  });
});

describe('PreviewEnsureJobProcessor review — repair trigger (F9, F11)', () => {
  test('a late ensure whose trigger turn did not produce HEAD starts no repair', async () => {
    const world = createPreviewTestWorld({ probeOutput: 'DOWN\n' });
    world.sandboxGateway.stderrOnStart = ['TypeError: x is not a function'];
    seedProject(world);
    const oldRevisionId = await commitRevision(world, BASE_FILES);
    await commitRevision(world, { ...BASE_FILES, 'src/App.tsx': 'broken(' });
    const lateTurn = seedTurn(world, { id: 'turn-edit-old', resultRevisionId: oldRevisionId });

    await runEnsure(
      world,
      ensurePayload({ revisionId: oldRevisionId, triggeredByTurnId: lateTurn.id })
    );

    expect(repairTurns(world)).toEqual([]);
    expect(world.codegenJobQueue.enqueuedJobs).toEqual([]);
    expect(eventsOfType(world, 'preview_failed')).toEqual([
      expect.objectContaining({ willRepair: false }),
    ]);
  });

  test('a deleted triggering turn ends without a repair and with build status failing', async () => {
    const world = createPreviewTestWorld({ probeOutput: 'DOWN\n' });
    world.sandboxGateway.stderrOnStart = ['TypeError: x is not a function'];
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);

    await runEnsure(world, ensurePayload({ revisionId, triggeredByTurnId: 'turn-deleted' }));

    expect(repairTurns(world)).toEqual([]);
    expect(world.codegenJobQueue.enqueuedJobs).toEqual([]);
    expect(world.sessionRepository.revisionBuildStatuses.get(revisionId)).toBe('failing');
    expect(eventsOfType(world, 'preview_failed')).toEqual([
      expect.objectContaining({ revisionId, willRepair: false }),
    ]);
  });

  test('a reused sandbox whose shown revision no longer exists gets every file of HEAD', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    const headRevisionId = await commitRevision(world, BASE_FILES);
    world.sandboxGateway.seedSandbox('sandbox-existing', 'running');
    seedSession(world, {
      status: 'ready',
      sandboxId: 'sandbox-existing',
      revisionId: 'rev-deleted',
      packageJsonSha256: sha256(BASE_FILES['package.json']),
    });

    await runEnsure(world, ensurePayload({ revisionId: headRevisionId }));

    expect(world.sandboxGateway.listFiles('sandbox-existing')).toEqual(
      Object.keys(BASE_FILES)
        .map((path) => `${APP_DIRECTORY}/${path}`)
        .sort()
    );
    expect(activeSession(world)).toMatchObject({ status: 'ready', revisionId: headRevisionId });
  });
});

describe('PreviewEnsureJobProcessor review — creating row taken by another worker (F12)', () => {
  test('when the creating row returned already has a sandbox, the job stops with PreviewLockLostError and creates none', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);
    world.sandboxGateway.seedSandbox('sandbox-other-worker', 'running');
    const insert = world.sessionRepository.insertCreatingPreviewSession.bind(
      world.sessionRepository
    );
    world.sessionRepository.insertCreatingPreviewSession = async (input) => {
      seedSession(world, {
        id: 'session-other-worker',
        projectId: PROJECT_ID,
        userId: USER_ID,
        status: 'creating',
        sandboxId: 'sandbox-other-worker',
      });
      return insert(input);
    };

    await expect(runEnsure(world, ensurePayload({ revisionId }))).rejects.toBeInstanceOf(
      PreviewLockLostError
    );
    expect(world.sandboxGateway.createdSandboxIds).toEqual([]);
    expect(activeSession(world)).toMatchObject({
      id: 'session-other-worker',
      sandboxId: 'sandbox-other-worker',
    });
  });
});
