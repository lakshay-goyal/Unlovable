import { ConflictError, NotFoundError } from 'backend/src/errors/api-error.ts';
import { CodeGenerationReadService } from 'backend/src/modules/plans/services/code-generation-read.service.ts';
import { LegacyProjectBackfillService } from 'backend/src/modules/plans/services/legacy-project-backfill.service.ts';
import { PreviewRestoreService } from 'backend/src/modules/plans/services/preview-restore.service.ts';
import { describe, expect, test } from 'bun:test';

import { PREVIEW_ENSURE_DEDUPLICATE_SECONDS, buildPreviewEnsureJobId } from '@repo/utils/constants';

import { InMemoryJobQueueProducer } from '../../../../durable-job-runtime/testing';
import { InMemoryRevisionStore } from '../../../../project-revisions/testing';
import { createInMemoryPlansModuleRepositories } from '../repositories/__tests__/in-memory-plans-module-repositories';

import type { PreviewJobPayload } from '@repo/shared-types';
import type { ParsedBoltArtifact } from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';

const ownerId = 'user-owner';
const strangerId = 'user-stranger';
const legacyXml =
  '<boltArtifact id="todo" title="Todo app">' +
  '<boltAction type="file" filePath="src/App.tsx">export default App;</boltAction>' +
  '</boltArtifact>';

/** Stand-in for spec 02's parser: reads file actions out of a Bolt artifact. */
function fakeParseBoltArtifactXml(xml: string): ParsedBoltArtifact {
  const files = [
    ...xml.matchAll(/<boltAction type="file" filePath="([^"]+)">([^<]*)<\/boltAction>/g),
  ].map((match) => ({ path: match[1]!, content: match[2]!, language: 'typescript' }));
  return {
    artifactId: null,
    title: null,
    files,
    shellCommands: [],
    ignoredActionTypes: [],
    isComplete: true,
    incompleteFilePath: null,
  };
}

function createKit(
  setup: { s3Configured?: boolean; downloadArtifactXml?: (key: string) => Promise<string> } = {}
) {
  const repositories = createInMemoryPlansModuleRepositories();
  const revisionStore = new InMemoryRevisionStore();
  const previewJobQueue = new InMemoryJobQueueProducer<PreviewJobPayload>();
  let idNumber = 0;
  const legacyProjectBackfill = new LegacyProjectBackfillService({
    generationStartRepository: repositories.generationStartRepository,
    revisionStore,
    parseBoltArtifactXml: fakeParseBoltArtifactXml,
    isS3ArtifactStorageConfigured: () => setup.s3Configured ?? false,
    downloadArtifactXml:
      setup.downloadArtifactXml ??
      (async () => {
        throw new Error('S3 is not configured in this test.');
      }),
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
    previewJobQueue,
    legacyProjectBackfill,
    codeGenerationRead,
  });
  const plan = repositories.store.addPlan({ userId: ownerId });
  return { ...repositories, revisionStore, previewJobQueue, service, plan };
}

function hasUnfinishedTurn(turns: { status: string }[]): boolean {
  return turns.some((turn) => turn.status === 'queued' || turn.status === 'running');
}

describe('PreviewRestoreService', () => {
  // TP10 (R8, E6)
  test('TP10 restoring twice queues one deduplicated preview.ensure for the head revision and answers both times', async () => {
    // Arrange
    const { service, store, previewJobQueue, plan } = createKit();
    const project = store.addProject({
      userId: ownerId,
      originPlanId: plan.id,
      headRevisionId: 'rev-head',
    });
    const record = store.addCodeGeneration({
      planId: plan.id,
      status: 'completed',
      projectId: project.id,
      turnId: 'turn-create',
      jobId: 'job-create',
      artifactS3Key: 'artifacts/cg.xml',
    });

    // Act
    const first = await service.restorePreviewForCodeGeneration({
      userId: ownerId,
      codeGenerationId: record.id,
    });
    const second = await service.restorePreviewForCodeGeneration({
      userId: ownerId,
      codeGenerationId: record.id,
    });

    // Assert
    expect(previewJobQueue.enqueuedJobs).toEqual([
      {
        jobId: buildPreviewEnsureJobId(project.id, 'rev-head'),
        deduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
        payload: {
          kind: 'preview.ensure',
          projectId: project.id,
          userId: ownerId,
          revisionId: 'rev-head',
          triggeredByTurnId: null,
          reason: 'legacy_restore',
        },
      },
    ]);
    expect((first as { codeGeneration: { id: string } }).codeGeneration.id).toBe(record.id);
    // The sandbox-control token carries a random nonce and wall-clock expiry, so it differs per call.
    type Body = {
      codeGeneration: unknown;
      sandboxControl: { url: string; heartbeatIntervalMs: number; token: string };
    };
    expect((second as Body).codeGeneration).toEqual((first as Body).codeGeneration);
    expect((second as Body).sandboxControl).toMatchObject({
      url: (first as Body).sandboxControl.url,
      heartbeatIntervalMs: (first as Body).sandboxControl.heartbeatIntervalMs,
      token: expect.any(String),
    });
  });

  // TP13 (R11, E9)
  test('TP13 an old generation whose S3 object is gone and has no XML or files answers the unavailable conflict', async () => {
    // Arrange
    const { service, store, previewJobQueue, plan } = createKit({
      s3Configured: true,
      downloadArtifactXml: async (key) => {
        throw new Error(`NoSuchKey: ${key}`);
      },
    });
    const record = store.addCodeGeneration({
      planId: plan.id,
      status: 'completed',
      artifactS3Key: 'artifacts/gone.xml',
    });

    // Act
    const restore = service.restorePreviewForCodeGeneration({
      userId: ownerId,
      codeGenerationId: record.id,
    });

    // Assert
    await expect(restore).rejects.toBeInstanceOf(ConflictError);
    await expect(restore).rejects.toThrow('Stored project artifact is unavailable.');
    expect(hasUnfinishedTurn(store.turns)).toBe(false);
    expect(previewJobQueue.enqueuedJobs).toEqual([]);
  });

  test('TP13 a backfill whose revision commit fails marks its turn failed and answers the unavailable conflict', async () => {
    // Arrange
    const { service, store, revisionStore, previewJobQueue, plan } = createKit();
    const record = store.addCodeGeneration({
      planId: plan.id,
      status: 'completed',
      artifactXml: legacyXml,
    });
    revisionStore.failNextCommitWith(new Error('S3 PutObject failed.'));

    // Act
    const restore = service.restorePreviewForCodeGeneration({
      userId: ownerId,
      codeGenerationId: record.id,
    });

    // Assert
    await expect(restore).rejects.toBeInstanceOf(ConflictError);
    await expect(restore).rejects.toThrow('Stored project artifact is unavailable.');
    expect(store.turns).toHaveLength(1);
    expect(store.turns[0]).toMatchObject({ status: 'failed', failureReason: 'internal_error' });
    expect(previewJobQueue.enqueuedJobs).toEqual([]);
  });

  test('a restore after a failed backfill claims the generation again and queues its preview', async () => {
    // Arrange: the first restore fails while committing revision 1.
    const { service, store, revisionStore, previewJobQueue, plan } = createKit();
    const record = store.addCodeGeneration({
      planId: plan.id,
      status: 'completed',
      artifactXml: legacyXml,
    });
    revisionStore.failNextCommitWith(new Error('S3 PutObject failed.'));
    await expect(
      service.restorePreviewForCodeGeneration({ userId: ownerId, codeGenerationId: record.id })
    ).rejects.toBeInstanceOf(ConflictError);
    const failedProject = store.projects[0]!;
    expect(failedProject.archivedAt).not.toBeNull();
    expect(store.codeGeneration(record.id)).toMatchObject({ projectId: null, turnId: null });

    // Act: the user retries.
    await service.restorePreviewForCodeGeneration({ userId: ownerId, codeGenerationId: record.id });

    // Assert: a fresh project got revision 1 and its preview was queued.
    const linkedProjectId = store.codeGeneration(record.id)!.projectId;
    expect(linkedProjectId).not.toBeNull();
    expect(linkedProjectId).not.toBe(failedProject.id);
    const headRevisionId = revisionStore.headRevisionIdByProject.get(linkedProjectId!)!;
    expect(previewJobQueue.enqueuedJobs.map((job) => job.payload)).toEqual([
      expect.objectContaining({
        kind: 'preview.ensure',
        projectId: linkedProjectId,
        revisionId: headRevisionId,
      }),
    ]);
  });

  // TP24 (R8, R11) — edge case from edge-case-finder
  test('TP24 a row linked to a missing project, or to a project without a head, answers the unavailable conflict and queues nothing', async () => {
    // Arrange
    const { service, store, previewJobQueue, plan } = createKit();
    const headless = store.addProject({ userId: ownerId, originPlanId: plan.id });
    const linkedToMissing = store.addCodeGeneration({
      planId: plan.id,
      status: 'completed',
      projectId: 'project-deleted',
    });
    const linkedToHeadless = store.addCodeGeneration({
      planId: plan.id,
      status: 'completed',
      projectId: headless.id,
    });

    // Act + Assert
    for (const record of [linkedToMissing, linkedToHeadless]) {
      const restore = service.restorePreviewForCodeGeneration({
        userId: ownerId,
        codeGenerationId: record.id,
      });
      await expect(restore).rejects.toBeInstanceOf(ConflictError);
      await expect(restore).rejects.toThrow('Stored project artifact is unavailable.');
    }
    expect(previewJobQueue.enqueuedJobs).toEqual([]);
  });

  // TP22 (R18) — the owner check, at service level
  test("TP22 another user's generation is answered not found and nothing is queued", async () => {
    // Arrange
    const { service, store, previewJobQueue, plan } = createKit();
    const project = store.addProject({ userId: ownerId, headRevisionId: 'rev-head' });
    const record = store.addCodeGeneration({
      planId: plan.id,
      status: 'completed',
      projectId: project.id,
    });

    // Act
    const restore = service.restorePreviewForCodeGeneration({
      userId: strangerId,
      codeGenerationId: record.id,
    });

    // Assert
    await expect(restore).rejects.toBeInstanceOf(NotFoundError);
    await expect(restore).rejects.toThrow('Code generation not found.');
    expect(previewJobQueue.enqueuedJobs).toEqual([]);
  });
});
