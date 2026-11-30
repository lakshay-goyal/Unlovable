/**
 * Spec 08 (001-architecture-revamp) TP28: while a project still has a legacy `code_generation`
 * row, preview progress is mirrored onto that row and its legacy event stream so the current
 * web playground keeps working; projects without a row are left alone.
 */
/**
 * Spec 08 (001-architecture-revamp) TP28: while a project still has a legacy `code_generation`
 * row, preview progress is mirrored onto that row and its legacy event stream so the current
 * web playground keeps working; projects without a row are left alone.
 */
import { describe, expect, test } from 'bun:test';

import { createPreviewTestWorld } from '../__fixtures__/preview-test-world';

const readyInput = {
  projectId: 'project-1',
  workerName: 'preview-worker-1',
  sandboxId: 'sbx-1',
  templateAlias: 'unlovable-vite-dev',
  previewUrl: 'https://3000-sbx-1.e2b.app',
  port: 3000,
};

describe('LegacyCodegenPreviewMirror', () => {
  test('TP28 with a code_generation row, ready updates its sandbox columns and publishes sandbox_status then sandbox_ready with its ids', async () => {
    const world = createPreviewTestWorld();
    world.sessionRepository.codeGenerationRow = { id: 'cg-1', jobId: 'job-cg-1', planId: 'plan-1' };
    const mirror = world.dependencies.legacyMirror;
    const now = world.clock.now();

    await mirror.mirrorSandboxReady(readyInput);

    expect(world.sessionRepository.legacyColumnUpdates).toEqual([
      expect.objectContaining({
        codeGenerationId: 'cg-1',
        status: 'ready',
        sandboxId: 'sbx-1',
        templateAlias: 'unlovable-vite-dev',
        previewUrl: 'https://3000-sbx-1.e2b.app',
        port: 3000,
        readyAt: now,
      }),
    ]);
    expect(world.legacyEvents.map((event) => event.type)).toEqual([
      'sandbox_status',
      'sandbox_ready',
    ]);
    expect(world.legacyEvents[0]).toMatchObject({ type: 'sandbox_status', status: 'ready' });
    expect(world.legacyEvents[1]).toEqual({
      type: 'sandbox_ready',
      jobId: 'job-cg-1',
      codeGenerationId: 'cg-1',
      planId: 'plan-1',
      workerId: 'preview-worker-1',
      sandboxId: 'sbx-1',
      template: 'unlovable-vite-dev',
      previewUrl: 'https://3000-sbx-1.e2b.app',
      port: 3000,
      createdAt: now.toISOString(),
    });
  });

  test('TP28 status and error mirror onto the row and use an empty job id when the row has none', async () => {
    const world = createPreviewTestWorld();
    world.sessionRepository.codeGenerationRow = { id: 'cg-2', jobId: null, planId: 'plan-2' };
    const mirror = world.dependencies.legacyMirror;

    await mirror.mirrorSandboxStatus({
      projectId: 'project-1',
      workerName: 'preview-worker-1',
      status: 'installing',
      message: 'Installing dependencies because package.json changed.',
      sandboxId: 'sbx-1',
      templateAlias: 'unlovable-vite-dev',
      port: null,
    });
    await mirror.mirrorSandboxError({
      projectId: 'project-1',
      workerName: 'preview-worker-1',
      sandboxId: null,
      templateAlias: null,
      message: 'Sandbox quota exceeded',
    });

    expect(world.sessionRepository.legacyColumnUpdates.map((update) => update.status)).toEqual([
      'installing',
      'failed',
    ]);
    expect(world.sessionRepository.legacyColumnUpdates[1]).toMatchObject({
      codeGenerationId: 'cg-2',
      errorMessage: 'Sandbox quota exceeded',
    });
    expect(world.legacyEvents).toEqual([
      expect.objectContaining({
        type: 'sandbox_status',
        status: 'installing',
        jobId: '',
        codeGenerationId: 'cg-2',
        planId: 'plan-2',
      }),
      expect.objectContaining({
        type: 'sandbox_error',
        message: 'Sandbox quota exceeded',
        jobId: '',
        codeGenerationId: 'cg-2',
      }),
    ]);
  });

  test('TP28 without a code_generation row nothing is written or published', async () => {
    const world = createPreviewTestWorld();
    world.sessionRepository.codeGenerationRow = null;
    const mirror = world.dependencies.legacyMirror;

    await mirror.mirrorSandboxReady(readyInput);
    await mirror.mirrorSandboxError({ ...readyInput, message: 'boom' });

    expect(world.sessionRepository.legacyColumnUpdates).toEqual([]);
    expect(world.legacyEvents).toEqual([]);
  });
});
