import {
  BadRequestError,
  ConflictError,
  ServiceUnavailableError,
} from 'backend/src/errors/api-error.ts';
import { CodeGenerationReadService } from 'backend/src/modules/plans/services/code-generation-read.service.ts';
import { LegacyProjectBackfillService } from 'backend/src/modules/plans/services/legacy-project-backfill.service.ts';
import { PreviewRestoreService } from 'backend/src/modules/plans/services/preview-restore.service.ts';
import { describe, expect, test } from 'bun:test';

import { InMemoryJobQueueProducer } from '../../../../durable-job-runtime/testing';
import { InMemoryRevisionStore } from '../../../../project-revisions/testing';
import { createInMemoryPlansModuleRepositories } from '../repositories/__tests__/in-memory-plans-module-repositories';

import type { PreviewJobPayload } from '@repo/shared-types';
import type {
  EnqueueJobInput,
  EnqueueJobResult,
  JobQueueProducer,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

const ownerId = 'user-owner';

/** A preview queue whose Redis is down. */
class UnavailablePreviewJobQueue implements JobQueueProducer<PreviewJobPayload> {
  readonly enqueuedJobs: EnqueueJobInput<PreviewJobPayload>[] = [];

  async enqueueJob(_input: EnqueueJobInput<PreviewJobPayload>): Promise<EnqueueJobResult> {
    throw new Error('connect ECONNREFUSED 127.0.0.1:6379');
  }
}

function createKit(setup: { previewJobQueue?: JobQueueProducer<PreviewJobPayload> } = {}) {
  const repositories = createInMemoryPlansModuleRepositories();
  const revisionStore = new InMemoryRevisionStore();
  const inMemoryQueue = new InMemoryJobQueueProducer<PreviewJobPayload>();
  let idNumber = 0;
  const legacyProjectBackfill = new LegacyProjectBackfillService({
    generationStartRepository: repositories.generationStartRepository,
    revisionStore,
    // A parser that always finds one file, so only the guard under test can stop a backfill.
    parseBoltArtifactXml: () => ({
      artifactId: null,
      title: null,
      files: [{ path: 'src/App.tsx', content: 'export default App;', language: 'typescript' }],
      shellCommands: [],
      ignoredActionTypes: [],
      isComplete: true,
      incompleteFilePath: null,
    }),
    isS3ArtifactStorageConfigured: () => false,
    downloadArtifactXml: async () => {
      throw new ConflictError('S3 is not reached in these tests.');
    },
    createId: () => {
      idNumber += 1;
      return `backfill-${idNumber}`;
    },
  });
  const codeGenerationRead = new CodeGenerationReadService({
    codeGenerationsRepository: repositories.codeGenerationsRepository,
    planRepository: repositories.planRepository,
    generationStartRepository: repositories.generationStartRepository,
    revisionStore,
    serializeFilesAsBoltArtifactXml: (input) => `<boltArtifact id="${input.artifactId}"/>`,
    getLanguageFromFilePath: () => 'typescript',
    hydrateCodeGenerationArtifact: async (row) => row,
  });
  const service = new PreviewRestoreService({
    codeGenerationsRepository: repositories.codeGenerationsRepository,
    planRepository: repositories.planRepository,
    generationStartRepository: repositories.generationStartRepository,
    previewJobQueue: setup.previewJobQueue ?? inMemoryQueue,
    legacyProjectBackfill,
    codeGenerationRead,
  });
  return { ...repositories, service, inMemoryQueue };
}

describe('PreviewRestoreService error paths', () => {
  // Change 10 — review finding F5 (a)
  test('a generation that is still running answers that the stored artifact is not ready yet', async () => {
    // Arrange
    const { service, store, inMemoryQueue } = createKit();
    const plan = store.addPlan({ userId: ownerId });
    const record = store.addCodeGeneration({
      planId: plan.id,
      status: 'running',
      artifactS3Key: 'artifacts/cg.xml',
    });

    // Act
    const restore = service.restorePreviewForCodeGeneration({
      userId: ownerId,
      codeGenerationId: record.id,
    });

    // Assert
    await expect(restore).rejects.toBeInstanceOf(BadRequestError);
    await expect(restore).rejects.toThrow('Stored project artifact is not ready yet.');
    expect(inMemoryQueue.enqueuedJobs).toEqual([]);
    expect(store.projects).toEqual([]);
  });

  // Change 10 — review finding F5 (b)
  test('a completed generation without a job id answers that its job metadata is unavailable', async () => {
    // Arrange
    const { service, store, inMemoryQueue } = createKit();
    const plan = store.addPlan({ userId: ownerId });
    const record = store.addCodeGeneration({
      planId: plan.id,
      status: 'completed',
      jobId: null,
      artifactS3Key: 'artifacts/cg.xml',
    });

    // Act
    const restore = service.restorePreviewForCodeGeneration({
      userId: ownerId,
      codeGenerationId: record.id,
    });

    // Assert
    await expect(restore).rejects.toBeInstanceOf(BadRequestError);
    await expect(restore).rejects.toThrow('Code generation job metadata is unavailable.');
    expect(inMemoryQueue.enqueuedJobs).toEqual([]);
    expect(store.projects).toEqual([]);
  });

  // Change 10 — review finding F5 (c)
  test('a preview queue that refuses the job answers service unavailable and queues nothing', async () => {
    // Arrange
    const previewJobQueue = new UnavailablePreviewJobQueue();
    const { service, store } = createKit({ previewJobQueue });
    const plan = store.addPlan({ userId: ownerId });
    const project = store.addProject({
      userId: ownerId,
      originPlanId: plan.id,
      headRevisionId: 'rev-head',
    });
    const record = store.addCodeGeneration({
      planId: plan.id,
      status: 'completed',
      projectId: project.id,
      jobId: 'job-create',
      artifactS3Key: 'artifacts/cg.xml',
    });

    // Act
    const restore = service.restorePreviewForCodeGeneration({
      userId: ownerId,
      codeGenerationId: record.id,
    });

    // Assert
    await expect(restore).rejects.toBeInstanceOf(ServiceUnavailableError);
    await expect(restore).rejects.toThrow(
      'Preview restore queue is unavailable. Start Redis and try again.'
    );
    expect(previewJobQueue.enqueuedJobs).toEqual([]);
  });

  // Change 10, R11 — review finding F5 (d)
  test('an unlinked old generation whose plan is gone answers the unavailable conflict without a backfill', async () => {
    // Arrange
    const { service, store, inMemoryQueue } = createKit();
    const record = store.addCodeGeneration({
      planId: 'plan-deleted',
      status: 'completed',
      artifactXml: '<boltArtifact id="todo"/>',
    });

    // Act
    const restore = service.restorePreviewForCodeGeneration({
      userId: ownerId,
      codeGenerationId: record.id,
    });

    // Assert
    await expect(restore).rejects.toBeInstanceOf(ConflictError);
    await expect(restore).rejects.toThrow('Stored project artifact is unavailable.');
    expect(store.projects).toEqual([]);
    expect(store.turns).toEqual([]);
    expect(store.codeGeneration(record.id)!.projectId).toBeNull();
    expect(inMemoryQueue.enqueuedJobs).toEqual([]);
  });
});
