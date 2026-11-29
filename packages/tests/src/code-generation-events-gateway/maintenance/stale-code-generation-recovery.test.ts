import { describe, expect, test } from 'bun:test';
import {
  PREVIEW_CREATION_STALE_MESSAGE,
  STALE_JOB_MESSAGE,
} from 'code-generation-events-gateway/src/generation-events-gateway-config.ts';
import { StaleCodeGenerationRecoveryTask } from 'code-generation-events-gateway/src/maintenance/stale-code-generation-recovery.ts';

import {
  CODEGEN_EVENTS_CHANNEL,
  PROJECT_EVENTS_CHANNEL,
  buildCodegenEventStreamKey,
  buildProjectEventStreamKey,
} from '@repo/service-integrations/constants';

import { FakeClock, InMemoryJobEventStream } from '../../durable-job-runtime/testing';

import { InMemoryStaleCodegenRowsRepository } from './__test-helpers__/in-memory-stale-codegen-rows.repository';

import type { PipelineLogger } from '@repo/shared-types/durable-job-runtime/index';

const NOW = new Date('2026-06-01T12:00:00.000Z');
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);
const silentLog: PipelineLogger = () => undefined;

function createReaper() {
  const repository = new InMemoryStaleCodegenRowsRepository();
  const eventStream = new InMemoryJobEventStream();
  const clock = new FakeClock(NOW);
  const reaper = new StaleCodeGenerationRecoveryTask({
    repository,
    eventWriter: eventStream,
    clock,
    log: silentLog,
  });
  return { repository, eventStream, clock, reaper };
}

function projectEvents(eventStream: InMemoryJobEventStream, projectId: string) {
  return eventStream.eventsForStream<Record<string, unknown>>(
    buildProjectEventStreamKey(projectId)
  );
}

function codegenEvents(eventStream: InMemoryJobEventStream, codeGenerationId: string) {
  return eventStream.eventsForStream<Record<string, unknown>>(
    buildCodegenEventStreamKey(codeGenerationId)
  );
}

describe('StaleCodeGenerationRecoveryTask', () => {
  // TP01 (R6, E1)
  test('TP01 fails turns running or queued longer than 45 minutes and publishes turn_failed for each', async () => {
    const { repository, eventStream, reaper } = createReaper();
    repository.addTurn({
      id: 'turn-running-44',
      projectId: 'project-a',
      status: 'running',
      startedAt: minutesAgo(44),
      createdAt: minutesAgo(50),
    });
    repository.addTurn({
      id: 'turn-running-46',
      projectId: 'project-b',
      status: 'running',
      startedAt: minutesAgo(46),
      createdAt: minutesAgo(47),
    });
    repository.addTurn({
      id: 'turn-queued-46',
      projectId: 'project-c',
      status: 'queued',
      createdAt: minutesAgo(46),
    });

    const counts = await reaper.runOneReaperPass();

    expect(counts.turns).toBe(2);
    expect(repository.turns.get('turn-running-44')?.status).toBe('running');
    expect(repository.turns.get('turn-running-46')).toMatchObject({
      status: 'failed',
      failureReason: 'stale_job',
      errorMessage: STALE_JOB_MESSAGE,
    });
    expect(repository.turns.get('turn-queued-46')?.status).toBe('failed');
    expect(projectEvents(eventStream, 'project-a')).toHaveLength(0);
    expect(projectEvents(eventStream, 'project-b').map((entry) => entry.event)).toEqual([
      {
        type: 'turn_failed',
        projectId: 'project-b',
        turnId: 'turn-running-46',
        reason: 'stale_job',
        message: STALE_JOB_MESSAGE,
        createdAt: NOW.toISOString(),
      },
    ]);
    expect(projectEvents(eventStream, 'project-c').map((entry) => entry.event.turnId)).toEqual([
      'turn-queued-46',
    ]);
    expect(
      eventStream.publishedMessages.filter((message) => message.channel === PROJECT_EVENTS_CHANNEL)
    ).toHaveLength(2);
  });

  // TP02 (R7, E3, E4)
  test('TP02 a stale create turn with an active codegen row also fails the row and publishes a legacy error', async () => {
    const { repository, eventStream, reaper } = createReaper();
    repository.addCodeGeneration({
      id: 'codegen-active',
      jobId: 'job-active',
      planId: 'plan-active',
      turnId: 'turn-create',
      status: 'running',
      updatedAt: minutesAgo(1),
    });
    repository.addTurn({
      id: 'turn-create',
      projectId: 'project-a',
      codeGenerationId: 'codegen-active',
      status: 'running',
      startedAt: minutesAgo(46),
    });

    await reaper.runOneReaperPass();

    expect(repository.codeGenerations.get('codegen-active')).toMatchObject({
      status: 'failed',
      errorMessage: STALE_JOB_MESSAGE,
    });
    expect(codegenEvents(eventStream, 'codegen-active').map((entry) => entry.event)).toEqual([
      {
        type: 'error',
        jobId: 'job-active',
        codeGenerationId: 'codegen-active',
        planId: 'plan-active',
        workerId: 'codegen-orchestrator-reaper',
        message: STALE_JOB_MESSAGE,
        createdAt: NOW.toISOString(),
      },
    ]);
    expect(
      eventStream.publishedMessages.filter((message) => message.channel === CODEGEN_EVENTS_CHANNEL)
    ).toHaveLength(1);
  });

  test('TP02 a stale turn whose codegen row already completed leaves the row alone and publishes no legacy error', async () => {
    const { repository, eventStream, reaper } = createReaper();
    repository.addCodeGeneration({
      id: 'codegen-done',
      turnId: 'turn-create',
      status: 'completed',
    });
    repository.addTurn({
      id: 'turn-create',
      projectId: 'project-a',
      codeGenerationId: 'codegen-done',
      status: 'running',
      startedAt: minutesAgo(46),
    });

    await reaper.runOneReaperPass();

    expect(repository.codeGenerations.get('codegen-done')?.status).toBe('completed');
    expect(codegenEvents(eventStream, 'codegen-done')).toHaveLength(0);
    expect(projectEvents(eventStream, 'project-a').map((entry) => entry.event.type)).toEqual([
      'turn_failed',
    ]);
  });

  test('TP02 a stale edit turn without a codegen row publishes only turn_failed', async () => {
    const { repository, eventStream, reaper } = createReaper();
    repository.addTurn({
      id: 'turn-edit',
      projectId: 'project-a',
      codeGenerationId: null,
      status: 'running',
      startedAt: minutesAgo(46),
    });

    await reaper.runOneReaperPass();

    expect(eventStream.publishedMessages.map((message) => message.channel)).toEqual([
      PROJECT_EVENTS_CHANNEL,
    ]);
  });

  // TP03 (R8)
  test('TP03 fails a legacy codegen row idle 46 minutes and a preview stuck creating 21 minutes', async () => {
    const { repository, eventStream, reaper } = createReaper();
    repository.addCodeGeneration({
      id: 'codegen-legacy-old',
      jobId: 'job-legacy',
      planId: 'plan-legacy',
      turnId: null,
      status: 'assigned',
      updatedAt: minutesAgo(46),
    });
    repository.addCodeGeneration({
      id: 'codegen-legacy-fresh',
      turnId: null,
      status: 'running',
      updatedAt: minutesAgo(44),
    });
    repository.addPreviewSession({
      id: 'preview-old',
      projectId: 'project-p',
      revisionId: 'revision-1',
      status: 'creating',
      updatedAt: minutesAgo(21),
    });
    repository.addPreviewSession({
      id: 'preview-fresh',
      projectId: 'project-q',
      status: 'creating',
      updatedAt: minutesAgo(19),
    });

    const counts = await reaper.runOneReaperPass();

    expect(counts).toEqual({ turns: 0, legacyCodeGenerations: 1, previewSessions: 1 });
    expect(repository.codeGenerations.get('codegen-legacy-old')?.status).toBe('failed');
    expect(repository.codeGenerations.get('codegen-legacy-fresh')?.status).toBe('running');
    expect(repository.previewSessions.get('preview-old')).toMatchObject({
      status: 'failed',
      errorMessage: PREVIEW_CREATION_STALE_MESSAGE,
    });
    expect(repository.previewSessions.get('preview-fresh')?.status).toBe('creating');
    expect(codegenEvents(eventStream, 'codegen-legacy-old').map((entry) => entry.event)).toEqual([
      {
        type: 'error',
        jobId: 'job-legacy',
        codeGenerationId: 'codegen-legacy-old',
        planId: 'plan-legacy',
        workerId: 'codegen-orchestrator-reaper',
        message: STALE_JOB_MESSAGE,
        createdAt: NOW.toISOString(),
      },
    ]);
    expect(projectEvents(eventStream, 'project-p').map((entry) => entry.event)).toEqual([
      {
        type: 'preview_failed',
        projectId: 'project-p',
        revisionId: 'revision-1',
        message: PREVIEW_CREATION_STALE_MESSAGE,
        willRepair: false,
        createdAt: NOW.toISOString(),
      },
    ]);
    expect(projectEvents(eventStream, 'project-q')).toHaveLength(0);
  });

  test('TP03 a failed legacy row with no job id publishes the error with an empty jobId', async () => {
    const { repository, eventStream, reaper } = createReaper();
    repository.addCodeGeneration({
      id: 'codegen-no-job',
      jobId: null,
      turnId: null,
      status: 'queued',
      updatedAt: minutesAgo(60),
    });

    await reaper.runOneReaperPass();

    expect(codegenEvents(eventStream, 'codegen-no-job')[0]?.event.jobId).toBe('');
  });

  // TP04 (R10, E2, E5)
  test('TP04 a turn the worker completes just before the update publishes nothing', async () => {
    const { repository, eventStream, reaper } = createReaper();
    repository.addTurn({
      id: 'turn-racing',
      projectId: 'project-a',
      status: 'running',
      startedAt: minutesAgo(46),
    });
    repository.runBeforeNextTurnUpdate(() => {
      repository.turns.get('turn-racing')!.status = 'completed';
    });

    const counts = await reaper.runOneReaperPass();

    expect(counts.turns).toBe(0);
    expect(repository.turns.get('turn-racing')?.status).toBe('completed');
    expect(eventStream.publishedMessages).toHaveLength(0);
  });

  test('TP04 running the pass twice publishes each event once', async () => {
    const { repository, eventStream, reaper } = createReaper();
    repository.addCodeGeneration({
      id: 'codegen-active',
      turnId: 'turn-create',
      status: 'running',
    });
    repository.addTurn({
      id: 'turn-create',
      projectId: 'project-a',
      codeGenerationId: 'codegen-active',
      status: 'running',
      startedAt: minutesAgo(46),
    });
    repository.addCodeGeneration({
      id: 'codegen-legacy',
      turnId: null,
      status: 'running',
      updatedAt: minutesAgo(46),
    });
    repository.addPreviewSession({
      id: 'preview-old',
      projectId: 'project-p',
      status: 'creating',
      updatedAt: minutesAgo(21),
    });

    const first = await reaper.runOneReaperPass();
    const second = await reaper.runOneReaperPass();

    expect(first).toEqual({ turns: 1, legacyCodeGenerations: 1, previewSessions: 1 });
    expect(second).toEqual({ turns: 0, legacyCodeGenerations: 0, previewSessions: 0 });
    expect(eventStream.publishedMessages).toHaveLength(4);
  });

  // TP16 (R6, R7, R12, E16)
  test('TP16 a failing codegen-row update for one turn does not stop the other turns or later steps', async () => {
    const { repository, eventStream, reaper } = createReaper();
    for (const suffix of ['1', '2', '3']) {
      repository.addCodeGeneration({
        id: `codegen-${suffix}`,
        turnId: `turn-${suffix}`,
        status: 'running',
      });
      repository.addTurn({
        id: `turn-${suffix}`,
        projectId: `project-${suffix}`,
        codeGenerationId: `codegen-${suffix}`,
        status: 'running',
        startedAt: minutesAgo(46),
      });
    }
    repository.addPreviewSession({
      id: 'preview-old',
      projectId: 'project-p',
      status: 'creating',
      updatedAt: minutesAgo(21),
    });
    repository.failNextCallWith('failCodeGenerationIfActive', new Error('connection reset'));

    const counts = await reaper.runOneReaperPass();

    expect(counts.turns).toBe(3);
    expect(counts.previewSessions).toBe(1);
    for (const suffix of ['1', '2', '3']) {
      expect(
        projectEvents(eventStream, `project-${suffix}`).map((entry) => entry.event.type)
      ).toEqual(['turn_failed']);
    }
    const failedCodegenRows = [...repository.codeGenerations.values()].filter(
      (row) => row.status === 'failed'
    );
    expect(failedCodegenRows).toHaveLength(2);
    expect(repository.previewSessions.get('preview-old')?.status).toBe('failed');
    expect(projectEvents(eventStream, 'project-p').map((entry) => entry.event.type)).toEqual([
      'preview_failed',
    ]);
  });

  // TP17 (R6, R8, E17)
  test('TP17 a rejected event publish is skipped and the pass still publishes later events and true counts', async () => {
    const { repository, eventStream, reaper } = createReaper();
    repository.addTurn({
      id: 'turn-a',
      projectId: 'project-a',
      status: 'running',
      startedAt: minutesAgo(46),
    });
    repository.addTurn({
      id: 'turn-b',
      projectId: 'project-b',
      status: 'running',
      startedAt: minutesAgo(46),
    });
    repository.addCodeGeneration({
      id: 'codegen-legacy',
      turnId: null,
      status: 'running',
      updatedAt: minutesAgo(46),
    });
    eventStream.failNextAppendWith(new Error('stream write failed'));

    const counts = await reaper.runOneReaperPass();

    expect(counts).toEqual({ turns: 2, legacyCodeGenerations: 1, previewSessions: 0 });
    expect(repository.turns.get('turn-a')?.status).toBe('failed');
    expect(repository.turns.get('turn-b')?.status).toBe('failed');
    const turnFailedEvents = eventStream.publishedMessages.filter(
      (message) => (message.message as { type?: string }).type === 'turn_failed'
    );
    expect(turnFailedEvents).toHaveLength(1);
    expect(codegenEvents(eventStream, 'codegen-legacy')).toHaveLength(1);
  });
});
