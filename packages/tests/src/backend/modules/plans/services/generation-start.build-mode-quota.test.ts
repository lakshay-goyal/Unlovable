import { TooManyRequestsError } from 'backend/src/errors/api-error.ts';
import { GenerationStartService } from 'backend/src/modules/plans/services/generation-start.service.ts';
import { createBackendEventPublisher } from 'backend/src/shared/events/backend-event-publisher.ts';
import { describe, expect, test } from 'bun:test';

import {
  InMemoryJobEventStream,
  InMemoryJobQueueProducer,
} from '../../../../durable-job-runtime/testing';
import { createInMemoryPlansModuleRepositories } from '../repositories/__tests__/in-memory-plans-module-repositories';

import type { CodegenJobPayload } from '@repo/shared-types';

const ownerId = 'user-owner';

function createOverQuotaService() {
  const repositories = createInMemoryPlansModuleRepositories();
  const queue = new InMemoryJobQueueProducer<CodegenJobPayload>();
  let idNumber = 0;
  const service = new GenerationStartService({
    planRepository: repositories.planRepository,
    codeGenerationsRepository: repositories.codeGenerationsRepository,
    generationStartRepository: repositories.generationStartRepository,
    codegenJobQueue: queue,
    eventPublisher: createBackendEventPublisher(new InMemoryJobEventStream()),
    assertUserCanStartAnotherGeneration: async () => {
      throw new TooManyRequestsError('You already have 2 generations running.');
    },
    createId: () => {
      idNumber += 1;
      return `generated-${idNumber}`;
    },
  });
  return { service, store: repositories.store, queue };
}

describe('GenerationStartService.startGenerationForBuildMode quota', () => {
  // TP07 (R6, E5) — build mode, review finding F2
  test('a build-mode request over the generation quota is refused before the parent plan is saved', async () => {
    // Arrange
    const { service, store, queue } = createOverQuotaService();

    // Act
    const start = service.startGenerationForBuildMode({
      userId: ownerId,
      payload: { prompt: 'Build a todo app', techStack: 'reactjs', mode: 'build' },
    });

    // Assert
    await expect(start).rejects.toBeInstanceOf(TooManyRequestsError);
    expect(store.plans).toEqual([]);
    expect(store.projects).toEqual([]);
    expect(store.turns).toEqual([]);
    expect(store.codeGenerations).toEqual([]);
    expect(queue.enqueuedJobs).toEqual([]);
  });
});
