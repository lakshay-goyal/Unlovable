/**
 * Spec 08 (001-architecture-revamp) TP27, TP39: a `preview.stop` job kills the project's
 * sandbox, closes its session and tells listeners; failures still free the project lock.
 */
/**
 * Spec 08 (001-architecture-revamp) TP27, TP39: a `preview.stop` job kills the project's
 * sandbox, closes its session and tells listeners; failures still free the project lock.
 */
import { describe, expect, test } from 'bun:test';
import { PreviewStopJobProcessor } from 'code-generation-worker/src/features/preview/jobs/preview-stop-job-processor.ts';
import { PreviewLockBusyError } from 'code-generation-worker/src/features/preview/locking/preview-errors.ts';

import {
  TEST_CONFIGURATION,
  createPreviewTestWorld,
  eventsOfType,
  previewLockKey,
  seedProject,
  seedSession,
  stopPayload,
  type PreviewTestWorld,
} from '../__fixtures__/preview-test-world';

function runStop(world: PreviewTestWorld) {
  const processor = new PreviewStopJobProcessor(world.dependencies);
  return processor.processStopJob(stopPayload(), world.context);
}

async function lockIsFree(world: PreviewTestWorld): Promise<boolean> {
  const handle = await world.lockProvider.acquireLock({
    lockKey: previewLockKey(),
    ttlMs: TEST_CONFIGURATION.previewLockTtlMs,
  });
  await handle?.release();
  return handle !== null;
}

describe('PreviewStopJobProcessor', () => {
  test('TP27 kills the sandbox, marks the session stopped with endedAt and publishes preview_status stopped', async () => {
    const world = createPreviewTestWorld();
    world.sessionRepository.codeGenerationRow = { id: 'cg-1', jobId: 'job-cg-1', planId: 'plan-1' };
    seedProject(world);
    world.sandboxGateway.seedSandbox('sandbox-live', 'running');
    const session = seedSession(world, { status: 'ready', sandboxId: 'sandbox-live' });

    await runStop(world);

    expect(world.sandboxGateway.sandboxes.has('sandbox-live')).toBe(false);
    expect(world.sessionRepository.sessions.find((row) => row.id === session.id)).toMatchObject({
      status: 'stopped',
      endedAt: world.clock.now(),
    });
    expect(eventsOfType(world, 'preview_status')).toEqual([
      expect.objectContaining({ status: 'stopped', message: 'The preview was stopped.' }),
    ]);
    expect(world.legacyEvents).toContainEqual(
      expect.objectContaining({
        type: 'sandbox_status',
        status: 'stopped',
        codeGenerationId: 'cg-1',
      })
    );
    expect(await lockIsFree(world)).toBe(true);
  });

  test('TP27 a sandbox E2B already removed still ends with the session stopped', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    const session = seedSession(world, { status: 'paused', sandboxId: 'sandbox-gone' });

    await runStop(world);

    expect(world.sessionRepository.sessions.find((row) => row.id === session.id)?.status).toBe(
      'stopped'
    );
  });

  test('TP27 with no active session the job resolves quietly and publishes nothing', async () => {
    const world = createPreviewTestWorld();
    world.sessionRepository.codeGenerationRow = { id: 'cg-1', jobId: 'job-cg-1', planId: 'plan-1' };
    seedProject(world);

    await runStop(world);

    expect(world.projectEvents).toEqual([]);
    expect(world.legacyEvents).toEqual([]);
    expect(await lockIsFree(world)).toBe(true);
  });

  test('TP27 a stop while another worker holds the lock throws PreviewLockBusyError', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    world.sandboxGateway.seedSandbox('sandbox-live', 'running');
    seedSession(world, { status: 'ready', sandboxId: 'sandbox-live' });
    await world.lockProvider.acquireLock({
      lockKey: previewLockKey(),
      ttlMs: TEST_CONFIGURATION.previewLockTtlMs,
    });

    await expect(runStop(world)).rejects.toBeInstanceOf(PreviewLockBusyError);
    expect(world.sandboxGateway.sandboxes.has('sandbox-live')).toBe(true);
  });

  test('TP39 a kill that fails with a non-missing error rejects, leaves the session active and frees the lock', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    world.sandboxGateway.seedSandbox('sandbox-live', 'running');
    const session = seedSession(world, { status: 'ready', sandboxId: 'sandbox-live' });
    world.sandboxGateway.failKillsWith(new Error('E2B answered 500'));

    await expect(runStop(world)).rejects.toThrow('E2B answered 500');
    expect(world.sessionRepository.sessions.find((row) => row.id === session.id)?.status).toBe(
      'ready'
    );
    expect(eventsOfType(world, 'preview_status')).toEqual([]);
    expect(await lockIsFree(world)).toBe(true);
  });
});
