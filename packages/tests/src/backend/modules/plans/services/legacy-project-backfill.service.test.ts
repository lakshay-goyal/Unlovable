import { CodeGenerationReadService } from 'backend/src/modules/plans/services/code-generation-read.service.ts';
import { LegacyProjectBackfillService } from 'backend/src/modules/plans/services/legacy-project-backfill.service.ts';
import { PreviewRestoreService } from 'backend/src/modules/plans/services/preview-restore.service.ts';
import { describe, expect, test } from 'bun:test';

import {
  PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
  buildPreviewEnsureJobId,
} from '@repo/service-integrations';

import { InMemoryJobQueueProducer } from '../../../../durable-job-runtime/testing';
import { InMemoryRevisionStore } from '../../../../project-revisions/testing';
import { createInMemoryPlansModuleRepositories } from '../repositories/__tests__/in-memory-plans-module-repositories';

import type { PreviewJobPayload } from '@repo/shared-types';
import type { ParsedBoltArtifact } from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';

const ownerId = 'user-owner';
const legacyXml =
  '<boltArtifact id="todo" title="Todo app">' +
  '<boltAction type="file" filePath="src/App.tsx">export default App;</boltAction>' +
  '<boltAction type="file" filePath="src/main.tsx">render(App);</boltAction>' +
  '</boltArtifact>';
const legacyFiles = [
  { path: 'src/App.tsx', content: 'export default App;' },
  { path: 'src/main.tsx', content: 'render(App);' },
];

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
  setup: {
    s3Configured?: boolean;
    downloadArtifactXml?: (key: string) => Promise<string>;
  } = {}
) {
  const repositories = createInMemoryPlansModuleRepositories();
  const revisionStore = new InMemoryRevisionStore();
  let idNumber = 0;
  const backfill = new LegacyProjectBackfillService({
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
  const plan = repositories.store.addPlan({ userId: ownerId });
  const planInput = {
    id: plan.id,
    prompt: plan.prompt,
    techStack: plan.techStack,
    generatedPlan: plan.generatedPlan,
  };
  return { ...repositories, revisionStore, backfill, plan, planInput };
}

function filesWithoutLanguage(files: { path: string; content: string }[]) {
  return files.map(({ path, content }) => ({ path, content }));
}

describe('LegacyProjectBackfillService', () => {
  // TP11 (R9, E7)
  test('TP11 an old generation is backfilled from its legacy XML into a project with revision 1', async () => {
    // Arrange
    const { backfill, store, revisionStore, plan, planInput } = createKit();
    const record = store.addCodeGeneration({
      planId: plan.id,
      status: 'completed',
      artifactXml: legacyXml,
    });

    // Act
    const result = await backfill.ensureProjectForCompletedCodeGeneration({
      userId: ownerId,
      record: { ...record },
      plan: planInput,
    });

    // Assert
    expect(store.projects).toHaveLength(1);
    expect(store.threads).toHaveLength(1);
    const project = store.projects[0]!;
    expect(project).toMatchObject({ userId: ownerId, originPlanId: plan.id, techStack: 'reactjs' });
    expect(result.projectId).toBe(project.id);
    expect(result.headRevisionId).toBe(revisionStore.headRevisionIdByProject.get(project.id)!);
    const committedFiles = await revisionStore.loadRevisionFiles({
      projectId: project.id,
      revisionId: result.headRevisionId,
    });
    expect(filesWithoutLanguage(committedFiles)).toEqual(legacyFiles);

    const turn = store.turns[0]!;
    expect(turn).toMatchObject({
      kind: 'create',
      status: 'completed',
      resultRevisionId: result.headRevisionId,
      codeGenerationId: record.id,
    });
    expect(store.codeGeneration(record.id)).toMatchObject({
      projectId: project.id,
      turnId: turn.id,
    });
  });

  test('TP11 an old generation stored in S3 is backfilled from the downloaded XML', async () => {
    // Arrange
    const { backfill, store, revisionStore, plan, planInput } = createKit({
      s3Configured: true,
      downloadArtifactXml: async (key) => {
        if (key !== 'artifacts/cg.xml') throw new Error(`NoSuchKey: ${key}`);
        return legacyXml;
      },
    });
    const record = store.addCodeGeneration({
      planId: plan.id,
      status: 'completed',
      artifactS3Key: 'artifacts/cg.xml',
    });

    // Act
    const result = await backfill.ensureProjectForCompletedCodeGeneration({
      userId: ownerId,
      record: { ...record },
      plan: planInput,
    });

    // Assert
    const committedFiles = await revisionStore.loadRevisionFiles({
      projectId: result.projectId,
      revisionId: result.headRevisionId,
    });
    expect(filesWithoutLanguage(committedFiles)).toEqual(legacyFiles);
  });

  test('TP11 an old generation with only the files jsonb is backfilled from those files', async () => {
    // Arrange
    const { backfill, store, revisionStore, plan, planInput } = createKit();
    const record = store.addCodeGeneration({
      planId: plan.id,
      status: 'completed',
      files: legacyFiles.map((file) => ({ ...file, language: 'typescript' })),
    });

    // Act
    const result = await backfill.ensureProjectForCompletedCodeGeneration({
      userId: ownerId,
      record: { ...record },
      plan: planInput,
    });

    // Assert
    const committedFiles = await revisionStore.loadRevisionFiles({
      projectId: result.projectId,
      revisionId: result.headRevisionId,
    });
    expect(filesWithoutLanguage(committedFiles)).toEqual(legacyFiles);
  });

  test('TP11 restoring an old generation backfills it and then queues preview.ensure for revision 1', async () => {
    // Arrange
    const kit = createKit();
    const record = kit.store.addCodeGeneration({
      planId: kit.plan.id,
      status: 'completed',
      artifactXml: legacyXml,
    });
    const previewJobQueue = new InMemoryJobQueueProducer<PreviewJobPayload>();
    const restore = new PreviewRestoreService({
      codeGenerationsRepository: kit.codeGenerationsRepository,
      planRepository: kit.planRepository,
      generationStartRepository: kit.generationStartRepository,
      previewJobQueue,
      legacyProjectBackfill: kit.backfill,
      codeGenerationRead: new CodeGenerationReadService({
        codeGenerationsRepository: kit.codeGenerationsRepository,
        planRepository: kit.planRepository,
        generationStartRepository: kit.generationStartRepository,
        revisionStore: kit.revisionStore,
        serializeFilesAsBoltArtifactXml: (input) => `<boltArtifact id="${input.artifactId}"/>`,
        getLanguageFromFilePath: () => 'typescript',
        hydrateCodeGenerationArtifact: async (row) => row,
      }),
    });

    // Act
    await restore.restorePreviewForCodeGeneration({ userId: ownerId, codeGenerationId: record.id });

    // Assert
    const projectId = kit.store.projects[0]!.id;
    const headRevisionId = kit.revisionStore.headRevisionIdByProject.get(projectId)!;
    expect(previewJobQueue.enqueuedJobs).toEqual([
      {
        jobId: buildPreviewEnsureJobId(projectId, headRevisionId),
        deduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
        payload: {
          kind: 'preview.ensure',
          projectId,
          userId: ownerId,
          revisionId: headRevisionId,
          triggeredByTurnId: null,
          reason: 'legacy_restore',
        },
      },
    ]);
  });

  // TP12 (R10, E8)
  test("TP12 a backfill that loses the claim reuses the winner's project and keeps exactly one project", async () => {
    // Arrange
    const { backfill, store, revisionStore, plan, planInput } = createKit();
    const winner = store.addProject({
      userId: ownerId,
      originPlanId: plan.id,
      headRevisionId: 'rev-winner',
    });
    const record = store.addCodeGeneration({
      planId: plan.id,
      status: 'completed',
      artifactXml: legacyXml,
      projectId: winner.id,
    });
    const staleRecord = { ...record, projectId: null };

    // Act
    const result = await backfill.ensureProjectForCompletedCodeGeneration({
      userId: ownerId,
      record: staleRecord,
      plan: planInput,
    });

    // Assert
    expect(result).toEqual({ projectId: winner.id, headRevisionId: 'rev-winner' });
    expect(store.projects).toHaveLength(1);
    expect(store.turns).toEqual([]);
    expect(revisionStore.headRevisionIdByProject.size).toBe(0);
  });

  // TP26 (R9) — edge case from edge-case-finder
  test('TP26 a backfill whose S3 download fails but which has legacy XML commits revision 1 from the XML', async () => {
    // Arrange
    const { backfill, store, revisionStore, plan, planInput } = createKit({
      s3Configured: true,
      downloadArtifactXml: async (key) => {
        throw new Error(`NoSuchKey: ${key}`);
      },
    });
    const record = store.addCodeGeneration({
      planId: plan.id,
      status: 'completed',
      artifactS3Key: 'artifacts/gone.xml',
      artifactXml: legacyXml,
    });

    // Act
    const result = await backfill.ensureProjectForCompletedCodeGeneration({
      userId: ownerId,
      record: { ...record },
      plan: planInput,
    });

    // Assert
    const committedFiles = await revisionStore.loadRevisionFiles({
      projectId: result.projectId,
      revisionId: result.headRevisionId,
    });
    expect(filesWithoutLanguage(committedFiles)).toEqual(legacyFiles);
    expect(store.turns[0]!.status).toBe('completed');
  });
});
