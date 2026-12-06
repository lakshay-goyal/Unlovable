/**
 * Spec 08 (001-architecture-revamp) TP29, TP30: the preview job router sends each job kind to
 * its processor, and the dead-letter handler closes the project's preview when a job gives up.
 * Real processors run against the spec 00 fakes, so routing is checked by its effect.
 */
/**
 * Spec 08 (001-architecture-revamp) TP29, TP30: the preview job router sends each job kind to
 * its processor, and the dead-letter handler closes the project's preview when a job gives up.
 * Real processors run against the spec 00 fakes, so routing is checked by its effect.
 */
import { describe, expect, test } from 'bun:test';
import { PreviewEnsureJobProcessor } from 'code-generation-worker/src/features/preview/jobs/ensure/preview-ensure-job-processor.ts';
import {
  createPreviewDeadLetterHandler,
  createPreviewJobRouter,
} from 'code-generation-worker/src/features/preview/jobs/preview-job-consumer.ts';
import { PreviewStopJobProcessor } from 'code-generation-worker/src/features/preview/jobs/preview-stop-job-processor.ts';

import { PermanentJobFailure } from '@repo/durable-job-runtime';
import { PREVIEW_DEAD_LETTER_MESSAGE } from '@repo/utils/constants/services/code-generation-worker';

import {
  BASE_FILES,
  activeSession,
  commitRevision,
  createPreviewTestWorld,
  ensurePayload,
  eventsOfType,
  seedProject,
  seedSession,
  stopPayload,
  type PreviewTestWorld,
} from '../__fixtures__/preview-test-world';

import type { PreviewJobPayload } from '@repo/shared-types';
import type { JobEnvelope } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

function envelope(payload: PreviewJobPayload): JobEnvelope<PreviewJobPayload> {
  return {
    jobId: 'preview-job-1',
    attempt: 1,
    enqueuedAt: '2026-11-28T10:00:00.000Z',
    availableAt: '2026-11-28T10:00:00.000Z',
    traceId: 'trace-1',
    payload,
  };
}

function createRouter(world: PreviewTestWorld) {
  return createPreviewJobRouter({
    ensure: new PreviewEnsureJobProcessor(world.dependencies),
    stop: new PreviewStopJobProcessor(world.dependencies),
  });
}

describe('createPreviewJobRouter', () => {
  test('TP29 an ensure job reaches the ensure processor and the preview becomes ready', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    const revisionId = await commitRevision(world, BASE_FILES);

    await createRouter(world)(envelope(ensurePayload({ revisionId })), world.context);

    expect(world.sandboxGateway.createdSandboxIds).toHaveLength(1);
    expect(activeSession(world)).toMatchObject({ status: 'ready', revisionId });
  });

  test('TP29 a stop job reaches the stop processor and the session is stopped', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    world.sandboxGateway.seedSandbox('sandbox-live', 'running');
    seedSession(world, { status: 'ready', sandboxId: 'sandbox-live' });

    await createRouter(world)(envelope(stopPayload()), world.context);

    expect(activeSession(world)).toBeUndefined();
    expect(world.sandboxGateway.sandboxes.has('sandbox-live')).toBe(false);
  });

  test('TP29 an unknown job kind is rejected with PermanentJobFailure', async () => {
    const world = createPreviewTestWorld();
    const unknown = {
      kind: 'preview.explode',
      projectId: 'project-1',
    } as unknown as PreviewJobPayload;

    const outcome = createRouter(world)(envelope(unknown), world.context);

    await expect(outcome).rejects.toBeInstanceOf(PermanentJobFailure);
    await expect(outcome).rejects.toThrow('Unknown preview job kind "preview.explode".');
  });
});

describe('createPreviewDeadLetterHandler', () => {
  test('TP30 a dead-lettered job marks the active session failed and publishes preview_failed with willRepair false', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    const session = seedSession(world, {
      status: 'ready',
      sandboxId: 'sandbox-live',
      revisionId: 'rev-7',
    });
    const handler = createPreviewDeadLetterHandler({
      sessionRepository: world.sessionRepository,
      publishProjectEventSafely: world.dependencies.publishProjectEventSafely,
      clock: world.clock,
    });

    await handler({
      envelope: envelope(ensurePayload({ revisionId: 'rev-7' })),
      rawEntry: '{}',
      errorMessage: 'Sandbox gateway timed out',
    });

    expect(world.sessionRepository.sessions.find((row) => row.id === session.id)).toMatchObject({
      status: 'failed',
      errorMessage: PREVIEW_DEAD_LETTER_MESSAGE,
    });
    expect(eventsOfType(world, 'preview_failed')).toEqual([
      expect.objectContaining({ projectId: 'project-1', revisionId: 'rev-7', willRepair: false }),
    ]);
  });

  test('TP30 a dead-lettered entry without an envelope only logs', async () => {
    const world = createPreviewTestWorld();
    seedProject(world);
    const session = seedSession(world, { status: 'ready', sandboxId: 'sandbox-live' });
    const handler = createPreviewDeadLetterHandler({
      sessionRepository: world.sessionRepository,
      publishProjectEventSafely: world.dependencies.publishProjectEventSafely,
      clock: world.clock,
    });

    await handler({ envelope: null, rawEntry: 'not json', errorMessage: 'Unparseable payload' });

    expect(world.sessionRepository.sessions.find((row) => row.id === session.id)?.status).toBe(
      'ready'
    );
    expect(world.projectEvents).toEqual([]);
  });
});
