import { describe, expect, test } from 'bun:test';
import { serviceConfiguration } from 'code-generation-worker/src/config/service-config.ts';
import {
  buildCodegenJobConsumerOptions,
  markDeadLetteredCodegenJobAsFailed,
  startCodegenJobConsumer,
  stopCodegenJobConsumer,
} from 'code-generation-worker/src/features/code-generation/codegen-job-consumer.ts';
import { createWorkerEventPublisher } from 'code-generation-worker/src/features/events/worker-event-publisher.ts';
import { routeCodegenJobToProcessor } from 'code-generation-worker/src/features/jobs/codegen-job-router.ts';

import {
  CODEGEN_JOBS_STREAM,
  CODEGEN_WORKERS_GROUP,
  JOB_RETRY_DELAYS_MS,
  buildCodegenEventStreamKey,
  buildProjectEventStreamKey,
} from '@repo/service-integrations/constants';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { parseCodegenJobPayload } from '@repo/validation-schemas';

import { FakeClock, InMemoryJobEventStream } from '../../../durable-job-runtime/testing';
import { InMemoryTurnRepository } from '../../testing/in-memory-turn-repository';

import { buildCreateJobPayload, buildTurnRecord } from './__test-helpers__/create-job-payload';
import { InMemoryCreateJobRepository } from './__test-helpers__/in-memory-create-job-repository';

import type {
  CodeGenerationStreamEvent,
  CodegenEditJobPayload,
  CodegenJobPayload,
  ProjectStreamEvent,
  TurnStatus,
} from '@repo/shared-types';
import type {
  JobConsumerOptions,
  JobEnvelope,
} from '@repo/shared-types/durable-job-runtime/job-queue-types';

const NOW = '2026-11-28T12:00:00.000Z';
const DEAD_LETTER_MESSAGE = 'This job failed too many times: connection refused';

function envelopeFor(payload: CodegenJobPayload): JobEnvelope<CodegenJobPayload> {
  return {
    jobId: 'job-dead-1',
    attempt: 3,
    enqueuedAt: '2026-11-28T11:00:00.000Z',
    availableAt: '2026-11-28T11:00:00.000Z',
    traceId: 'trace-1',
    payload,
  };
}

function createDeadLetterSetup(turnStatus: TurnStatus = 'running') {
  const clock = new FakeClock(new Date(NOW));
  const turnRepository = new InMemoryTurnRepository(clock);
  const createJobRepository = new InMemoryCreateJobRepository();
  const eventStream = new InMemoryJobEventStream();
  const createPayload = buildCreateJobPayload();
  turnRepository.turns.set(createPayload.turnId, buildTurnRecord(createPayload, turnStatus));
  createJobRepository.addCodeGeneration(createPayload.codeGenerationId, 'running');

  return {
    createPayload,
    turnRepository,
    createJobRepository,
    eventStream,
    dependencies: {
      turnRepository,
      createJobRepository,
      eventPublisher: createWorkerEventPublisher(eventStream),
      clock,
    },
    turn: () => turnRepository.turns.get(createPayload.turnId) ?? null,
    codeGenerationRow: () => createJobRepository.rows.get(createPayload.codeGenerationId) ?? null,
    projectEvents: (): ProjectStreamEvent[] =>
      eventStream
        .eventsForStream<ProjectStreamEvent>(buildProjectEventStreamKey(createPayload.projectId))
        .map((entry) => entry.event),
    legacyEvents: (): CodeGenerationStreamEvent[] =>
      eventStream
        .eventsForStream<CodeGenerationStreamEvent>(
          buildCodegenEventStreamKey(createPayload.codeGenerationId)
        )
        .map((entry) => entry.event),
  };
}

describe('codegen job consumer options', () => {
  // TP19 (R1)
  test('TP19 the consumer reads the codegen stream with the configured group, concurrency, attempts, parser and router', () => {
    const options = buildCodegenJobConsumerOptions();

    expect(options.redisUrl).toBe(serviceConfiguration.redisUrl);
    expect(options.streamKey).toBe(CODEGEN_JOBS_STREAM);
    expect(options.groupName).toBe(CODEGEN_WORKERS_GROUP);
    expect(options.workerNamePrefix).toBe('codegen');
    expect(options.concurrency).toBe(serviceConfiguration.codegenWorkerConcurrency);
    expect(options.maxAttempts).toBe(serviceConfiguration.jobMaxAttempts);
    expect(options.retryDelaysMs).toEqual(JOB_RETRY_DELAYS_MS);
    expect(options.leaseExtendIntervalMs).toBe(serviceConfiguration.jobLeaseExtendIntervalMs);
    expect(options.reclaimIdleAfterMs).toBe(serviceConfiguration.jobReclaimIdleMs);
    expect(options.blockTimeoutMs).toBe(serviceConfiguration.jobBlockTimeoutMs);
    // eslint-disable-next-line @typescript-eslint/unbound-method -- Compare callback identity without invoking the method.
    expect(options.parsePayload).toBe(parseCodegenJobPayload);
    // eslint-disable-next-line @typescript-eslint/unbound-method -- Compare callback identity without invoking the method.
    expect(options.handleJob).toBe(routeCodegenJobToProcessor);
    expect(options.log).toBe(logGenerationPipelineEvent);
  });

  test('TP19 the options dead-letter handler fails the turn through the injected dependencies', async () => {
    const setup = createDeadLetterSetup();
    const options = buildCodegenJobConsumerOptions(setup.dependencies);

    await options.onJobDeadLettered({
      envelope: envelopeFor(setup.createPayload),
      rawEntry: '{}',
      errorMessage: 'connection refused',
    });

    expect(setup.turn()?.status).toBe('failed');
    expect(setup.turn()?.failureReason).toBe('dead_letter');
  });
});

describe('codegen job consumer lifecycle', () => {
  // TP20 (R1, R2)
  test('TP20 starting with an injected consumer factory starts one consumer and stopping stops it', async () => {
    const fakeConsumer = {
      receivedOptions: [] as JobConsumerOptions<CodegenJobPayload>[],
      startCount: 0,
      stopCount: 0,
      async start() {
        this.startCount += 1;
      },
      async stop() {
        this.stopCount += 1;
      },
    };

    await startCodegenJobConsumer((options) => {
      fakeConsumer.receivedOptions.push(options);
      return fakeConsumer;
    });

    expect(fakeConsumer.startCount).toBe(1);
    expect(fakeConsumer.stopCount).toBe(0);
    expect(fakeConsumer.receivedOptions.map((options) => options.streamKey)).toEqual([
      CODEGEN_JOBS_STREAM,
    ]);

    await stopCodegenJobConsumer();

    expect(fakeConsumer.stopCount).toBe(1);
  });
});

describe('markDeadLetteredCodegenJobAsFailed', () => {
  // TP21 (R3)
  test('TP21 a dead-lettered create job fails its turn and code generation and publishes turn_failed and legacy error', async () => {
    const setup = createDeadLetterSetup();
    const { createPayload } = setup;

    await markDeadLetteredCodegenJobAsFailed(
      {
        envelope: envelopeFor(createPayload),
        rawEntry: '{}',
        errorMessage: 'connection refused',
      },
      setup.dependencies
    );

    expect(setup.turn()?.status).toBe('failed');
    expect(setup.turn()?.failureReason).toBe('dead_letter');
    expect(setup.turn()?.errorMessage).toBe(DEAD_LETTER_MESSAGE);
    expect(setup.codeGenerationRow()?.status).toBe('failed');
    expect(setup.codeGenerationRow()?.errorMessage).toBe(DEAD_LETTER_MESSAGE);
    expect(setup.projectEvents()).toEqual([
      {
        type: 'turn_failed',
        projectId: createPayload.projectId,
        turnId: createPayload.turnId,
        reason: 'dead_letter',
        message: DEAD_LETTER_MESSAGE,
        createdAt: NOW,
      },
    ]);
    expect(setup.legacyEvents()).toEqual([
      {
        type: 'error',
        jobId: 'job-dead-1',
        codeGenerationId: createPayload.codeGenerationId,
        planId: createPayload.planId,
        workerId: 'dead-letter',
        message: DEAD_LETTER_MESSAGE,
        createdAt: NOW,
      },
    ]);
  });

  test('TP21 a very long error message is cut to 1000 characters', async () => {
    const setup = createDeadLetterSetup();

    await markDeadLetteredCodegenJobAsFailed(
      {
        envelope: envelopeFor(setup.createPayload),
        rawEntry: '{}',
        errorMessage: 'x'.repeat(5_000),
      },
      setup.dependencies
    );

    expect(setup.turn()?.errorMessage?.length).toBe(1_000);
    expect(setup.turn()?.errorMessage?.startsWith('This job failed too many times: x')).toBe(true);
  });

  // TP22 (R3, E14)
  test('TP22 a dead-lettered edit job fails only the turn and publishes only turn_failed', async () => {
    const setup = createDeadLetterSetup();
    const editPayload: CodegenEditJobPayload = {
      kind: 'codegen.edit',
      projectId: setup.createPayload.projectId,
      threadId: setup.createPayload.threadId,
      turnId: setup.createPayload.turnId,
      userId: setup.createPayload.userId,
      baseRevisionId: 'rev_1',
      userMessage: 'Make the hero blue',
      techStack: 'reactjs',
    };

    await markDeadLetteredCodegenJobAsFailed(
      { envelope: envelopeFor(editPayload), rawEntry: '{}', errorMessage: 'connection refused' },
      setup.dependencies
    );

    expect(setup.turn()?.status).toBe('failed');
    expect(setup.turn()?.failureReason).toBe('dead_letter');
    expect(setup.codeGenerationRow()?.status).toBe('running');
    expect(setup.projectEvents().map((event) => event.type)).toEqual(['turn_failed']);
    expect(
      setup.eventStream.publishedMessages.filter(
        (published) => (published.message as { type?: string }).type === 'error'
      )
    ).toEqual([]);
  });

  test('TP22 an unreadable dead-letter entry changes nothing and publishes nothing', async () => {
    const setup = createDeadLetterSetup();

    await markDeadLetteredCodegenJobAsFailed(
      { envelope: null, rawEntry: 'not json', errorMessage: 'bad entry' },
      setup.dependencies
    );

    expect(setup.turn()?.status).toBe('running');
    expect(setup.codeGenerationRow()?.status).toBe('running');
    expect(setup.eventStream.publishedMessages).toEqual([]);
  });

  // TP24 (R3)
  test('TP24 a dead-lettered create job whose turn already completed leaves the turn and row alone and publishes nothing', async () => {
    const setup = createDeadLetterSetup('completed');

    await markDeadLetteredCodegenJobAsFailed(
      {
        envelope: envelopeFor(setup.createPayload),
        rawEntry: '{}',
        errorMessage: 'connection refused',
      },
      setup.dependencies
    );

    expect(setup.turn()?.status).toBe('completed');
    expect(setup.codeGenerationRow()?.status).toBe('running');
    expect(setup.eventStream.publishedMessages).toEqual([]);
  });

  // TP26 (R3)
  test('TP26 a dead-letter envelope whose payload is invalid changes nothing and publishes nothing', async () => {
    const setup = createDeadLetterSetup();
    const { codeGenerationId: _dropped, ...payloadWithoutCodeGenerationId } = setup.createPayload;

    await markDeadLetteredCodegenJobAsFailed(
      {
        envelope: envelopeFor(payloadWithoutCodeGenerationId as unknown as CodegenJobPayload),
        rawEntry: '{}',
        errorMessage: 'invalid payload',
      },
      setup.dependencies
    );

    expect(setup.turn()?.status).toBe('running');
    expect(setup.codeGenerationRow()?.status).toBe('running');
    expect(setup.eventStream.publishedMessages).toEqual([]);
  });
});
