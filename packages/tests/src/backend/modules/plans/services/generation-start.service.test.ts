import {
  BadRequestError,
  NotFoundError,
  ServiceUnavailableError,
  TooManyRequestsError,
} from 'backend/src/errors/api-error.ts';
import { GenerationStartService } from 'backend/src/modules/plans/services/generation-start.service.ts';
import { createBackendEventPublisher } from 'backend/src/shared/events/backend-event-publisher.ts';
import { describe, expect, test } from 'bun:test';

import {
  InMemoryJobEventStream,
  InMemoryJobQueueProducer,
} from '../../../../durable-job-runtime/testing';
import { createInMemoryPlansModuleRepositories } from '../repositories/__tests__/in-memory-plans-module-repositories';

import type { CodegenJobPayload } from '@repo/shared-types';
import type {
  EnqueueJobInput,
  EnqueueJobResult,
  JobQueueProducer,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

const ownerId = 'user-owner';
const strangerId = 'user-stranger';
const generatedPlan = { title: 'Todo app', summary: 'A todo app.', sections: [] };

type ResponseData = {
  codeGeneration: { id: string; projectId: string | null; turnId: string | null };
  jobId: string;
  planId?: string;
  stream: { url: string; token: string; expiresAt: string };
};

/** A codegen queue whose Redis is down. */
class UnavailableCodegenJobQueue implements JobQueueProducer<CodegenJobPayload> {
  async enqueueJob(_input: EnqueueJobInput<CodegenJobPayload>): Promise<EnqueueJobResult> {
    throw new Error('connect ECONNREFUSED 127.0.0.1:6379');
  }
}

function createService(
  setup: {
    queue?: JobQueueProducer<CodegenJobPayload>;
    quota?: (userId: string) => Promise<void>;
  } = {}
) {
  const repositories = createInMemoryPlansModuleRepositories();
  const queue = new InMemoryJobQueueProducer<CodegenJobPayload>();
  const eventStream = new InMemoryJobEventStream();
  let idNumber = 0;
  const service = new GenerationStartService({
    planRepository: repositories.planRepository,
    codeGenerationsRepository: repositories.codeGenerationsRepository,
    generationStartRepository: repositories.generationStartRepository,
    codegenJobQueue: setup.queue ?? queue,
    eventPublisher: createBackendEventPublisher(eventStream),
    assertUserCanStartAnotherGeneration: setup.quota ?? (async () => undefined),
    createId: () => {
      idNumber += 1;
      return `generated-${idNumber}`;
    },
  });
  return { service, store: repositories.store, queue, eventStream };
}

function eventsOn(eventStream: InMemoryJobEventStream, streamKey: string) {
  return eventStream.eventsForStream(streamKey).map((stored) => stored.event);
}

describe('GenerationStartService.startGenerationForApprovedPlan', () => {
  // TP03 (R3, R4)
  test('TP03 approving a completed plan creates project, thread, create turn and code generation, queues codegen.create and announces it', async () => {
    // Arrange
    const { service, store, queue, eventStream } = createService();
    const plan = store.addPlan({ userId: ownerId, generatedPlan });

    // Act
    const result = await service.startGenerationForApprovedPlan({
      userId: ownerId,
      planId: plan.id,
    });

    // Assert — records
    expect(store.projects).toHaveLength(1);
    expect(store.threads).toHaveLength(1);
    expect(store.turns).toHaveLength(1);
    expect(store.codeGenerations).toHaveLength(1);
    const [project] = store.projects;
    const [thread] = store.threads;
    const [turn] = store.turns;
    const [codeGeneration] = store.codeGenerations;
    expect(project).toMatchObject({
      name: 'Todo app',
      techStack: 'reactjs',
      originPlanId: plan.id,
      userId: ownerId,
    });
    expect(thread).toMatchObject({ projectId: project!.id, title: 'Main' });
    expect(turn).toMatchObject({
      kind: 'create',
      status: 'queued',
      userMessage: plan.prompt,
      planId: plan.id,
      codeGenerationId: codeGeneration!.id,
      projectId: project!.id,
      threadId: thread!.id,
    });
    expect(codeGeneration).toMatchObject({
      status: 'queued',
      projectId: project!.id,
      turnId: turn!.id,
      jobId: turn!.jobId,
      planId: plan.id,
    });

    // Assert — durable job
    expect(queue.enqueuedJobs).toHaveLength(1);
    expect(queue.enqueuedJobs[0]!.jobId).toBe(turn!.jobId);
    expect(queue.enqueuedJobs[0]!.payload).toEqual({
      kind: 'codegen.create',
      projectId: project!.id,
      threadId: thread!.id,
      turnId: turn!.id,
      codeGenerationId: codeGeneration!.id,
      planId: plan.id,
      userId: ownerId,
      prompt: plan.prompt,
      techStack: 'reactjs',
      mode: 'plan',
      generatedPlan,
      queryMeaning: null,
    });

    // Assert — both streams
    expect(eventsOn(eventStream, `stream:events:codegen:${codeGeneration!.id}`)).toEqual([
      {
        type: 'queued',
        jobId: turn!.jobId,
        codeGenerationId: codeGeneration!.id,
        planId: plan.id,
        message: 'Code generation queued.',
        createdAt: expect.any(String),
      },
    ]);
    expect(eventsOn(eventStream, `stream:events:project:${project!.id}`)).toEqual([
      {
        type: 'turn_queued',
        projectId: project!.id,
        turnId: turn!.id,
        kind: 'create',
        createdAt: expect.any(String),
      },
    ]);

    // Assert — today's response plus projectId/turnId
    expect(result.statusCode).toBe(202);
    expect(result.message).toBe('Code generation queued.');
    const data = result.data as ResponseData;
    expect(data.codeGeneration.id).toBe(codeGeneration!.id);
    expect(data.codeGeneration.projectId).toBe(project!.id);
    expect(data.codeGeneration.turnId).toBe(turn!.id);
    expect(data.jobId).toBe(turn!.jobId);
    expect(data.stream.url).toContain('/ws/codegen');
    expect(data.stream.url).toContain(`jobId=${turn!.jobId}`);
  });

  // TP04 (R3, E3)
  test('TP04 approving after a failed generation reuses the head-less project with a new turn', async () => {
    // Arrange
    const { service, store } = createService();
    const plan = store.addPlan({ userId: ownerId, generatedPlan });
    const failedProject = store.addProject({ originPlanId: plan.id, userId: ownerId });
    const failedThread = store.addThread(failedProject.id);
    const failedTurn = store.addTurn({
      projectId: failedProject.id,
      threadId: failedThread.id,
      status: 'failed',
      failureReason: 'llm_timeout',
    });
    store.addCodeGeneration({
      planId: plan.id,
      status: 'failed',
      projectId: failedProject.id,
      turnId: failedTurn.id,
    });

    // Act
    const result = await service.startGenerationForApprovedPlan({
      userId: ownerId,
      planId: plan.id,
    });

    // Assert
    expect(result.statusCode).toBe(202);
    expect(store.projects).toHaveLength(1);
    expect(store.turns).toHaveLength(2);
    const newTurn = store.turns[1]!;
    expect(newTurn).toMatchObject({
      projectId: failedProject.id,
      threadId: failedThread.id,
      status: 'queued',
    });
    expect((result.data as ResponseData).codeGeneration.projectId).toBe(failedProject.id);
  });

  // TP06 (R5, E4)
  test('TP06 a codegen queue that is down marks the generation and its turn failed and answers service unavailable', async () => {
    // Arrange
    const { service, store, eventStream } = createService({
      queue: new UnavailableCodegenJobQueue(),
    });
    const plan = store.addPlan({ userId: ownerId, generatedPlan });

    // Act
    const start = service.startGenerationForApprovedPlan({ userId: ownerId, planId: plan.id });

    // Assert
    await expect(start).rejects.toBeInstanceOf(ServiceUnavailableError);
    await expect(start).rejects.toThrow(
      'Code generation queue is unavailable. Start Redis and try again.'
    );
    expect(store.codeGenerations[0]!.status).toBe('failed');
    expect(store.turns[0]!.status).toBe('failed');
    expect(store.turns[0]!.failureReason).toBe('internal_error');
    expect(eventsOn(eventStream, `stream:events:codegen:${store.codeGenerations[0]!.id}`)).toEqual(
      []
    );
  });

  // TP07 (R6, E5)
  test('TP07 a user over the generation quota is refused before any record is created', async () => {
    // Arrange
    const { service, store, queue } = createService({
      quota: async () => {
        throw new TooManyRequestsError('You already have 2 generations running.');
      },
    });
    const plan = store.addPlan({ userId: ownerId, generatedPlan });

    // Act
    const start = service.startGenerationForApprovedPlan({ userId: ownerId, planId: plan.id });

    // Assert
    await expect(start).rejects.toBeInstanceOf(TooManyRequestsError);
    expect(store.projects).toEqual([]);
    expect(store.turns).toEqual([]);
    expect(store.codeGenerations).toEqual([]);
    expect(queue.enqueuedJobs).toEqual([]);
  });

  // TP08 (R7, E2)
  test('TP08 approving a plan that already has a completed generation returns it with 200 and creates nothing', async () => {
    // Arrange
    const { service, store, queue } = createService();
    const plan = store.addPlan({ userId: ownerId, generatedPlan });
    const existing = store.addCodeGeneration({
      planId: plan.id,
      status: 'completed',
      jobId: 'job-existing',
    });

    // Act
    const result = await service.startGenerationForApprovedPlan({
      userId: ownerId,
      planId: plan.id,
    });

    // Assert
    expect(result.statusCode).toBe(200);
    expect(result.message).toBe('Code generation already exists.');
    const data = result.data as ResponseData;
    expect(data.codeGeneration.id).toBe(existing.id);
    expect(data.jobId).toBe('job-existing');
    expect(data.stream.url).toContain('jobId=job-existing');
    expect(store.codeGenerations).toHaveLength(1);
    expect(store.projects).toEqual([]);
    expect(store.turns).toEqual([]);
    expect(queue.enqueuedJobs).toEqual([]);
  });

  // TP09 (R3, E2, R18)
  test("TP09 today's approval guards still answer with today's messages", async () => {
    // Arrange
    const { service, store } = createService();
    const running = store.addPlan({ userId: ownerId, status: 'running', generatedPlan });
    const empty = store.addPlan({ userId: ownerId, generatedPlan: null });
    const invalid = store.addPlan({
      userId: ownerId,
      generatedPlan,
      queryValidation: { isValid: false },
    });
    const strangersPlan = store.addPlan({ userId: strangerId, generatedPlan });

    // Act + Assert
    const approve = (planId: string) =>
      service.startGenerationForApprovedPlan({ userId: ownerId, planId });

    await expect(approve('plan-that-does-not-exist')).rejects.toBeInstanceOf(NotFoundError);
    await expect(approve('plan-that-does-not-exist')).rejects.toThrow('Plan not found.');
    await expect(approve(strangersPlan.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(approve(running.id)).rejects.toBeInstanceOf(BadRequestError);
    await expect(approve(running.id)).rejects.toThrow('Plan must be completed before approval.');
    await expect(approve(empty.id)).rejects.toThrow('Plan does not have generated content.');
    await expect(approve(invalid.id)).rejects.toBeInstanceOf(BadRequestError);
    await expect(approve(invalid.id)).rejects.toThrow('Invalid plans cannot be approved.');
    expect(store.codeGenerations).toEqual([]);
  });

  // TP28 (R4) — edge case from edge-case-finder
  test('TP28 a failing event append after a successful enqueue still answers 202 and keeps the generation queued', async () => {
    // Arrange
    const { service, store, queue, eventStream } = createService();
    const plan = store.addPlan({ userId: ownerId, generatedPlan });
    eventStream.failNextAppendWith(new Error('redis append failed'));

    // Act
    const result = await service.startGenerationForApprovedPlan({
      userId: ownerId,
      planId: plan.id,
    });

    // Assert
    expect(result.statusCode).toBe(202);
    expect(queue.enqueuedJobs).toHaveLength(1);
    expect(store.codeGenerations[0]!.status).toBe('queued');
    expect(store.turns[0]!.status).toBe('queued');
  });
});

describe('GenerationStartService.startGenerationForBuildMode', () => {
  // TP05 (R4)
  test('TP05 build mode saves a parent plan, names the project from the prompt and queues a create job with the stub plan', async () => {
    // Arrange
    const { service, store, queue } = createService();
    const prompt = `Build a landing page for a bakery ${'with many details '.repeat(6)}`;
    const payload = { prompt, techStack: 'nextjs', mode: 'build' } as const;

    // Act
    const result = await service.startGenerationForBuildMode({ userId: ownerId, payload });

    // Assert
    expect(result.statusCode).toBe(202);
    expect(result.message).toBe('Code generation queued.');
    expect(store.plans).toHaveLength(1);
    const parentPlan = store.plans[0]!;
    expect(parentPlan).toMatchObject({ status: 'saved', jobId: null, prompt, mode: 'build' });
    expect(store.projects).toHaveLength(1);
    expect(store.projects[0]).toMatchObject({
      name: prompt.slice(0, 80),
      techStack: 'nextjs',
      originPlanId: parentPlan.id,
    });
    expect(store.turns[0]).toMatchObject({
      kind: 'create',
      status: 'queued',
      planId: parentPlan.id,
    });

    expect(queue.enqueuedJobs).toHaveLength(1);
    expect(queue.enqueuedJobs[0]!.payload).toMatchObject({
      kind: 'codegen.create',
      planId: parentPlan.id,
      projectId: store.projects[0]!.id,
      turnId: store.turns[0]!.id,
      mode: 'build',
      techStack: 'nextjs',
      queryMeaning: null,
      generatedPlan: {
        title: prompt.slice(0, 80),
        summary: 'Build mode: code generated directly from the prompt without a plan.',
        sections: [],
      },
    });

    const data = result.data as ResponseData;
    expect(data.planId).toBe(parentPlan.id);
    expect(data.codeGeneration.projectId).toBe(store.projects[0]!.id);
    expect(data.codeGeneration.turnId).toBe(store.turns[0]!.id);
  });
});
