import { CodeGenerationReadService } from 'backend/src/modules/plans/services/code-generation-read.service.ts';
import { describe, expect, test } from 'bun:test';

import { InMemoryRevisionStore } from '../../../../project-revisions/testing';
import { createInMemoryPlansModuleRepositories } from '../repositories/__tests__/in-memory-plans-module-repositories';

import type { RevisionFile } from '@repo/shared-types/project-revisions/revision-types';

const ownerId = 'user-owner';

/** Stand-in for spec 02's serializer: readable, and enough to prove which files were serialized. */
function fakeSerializeFilesAsBoltArtifactXml(input: {
  artifactId: string;
  title: string;
  files: { path: string; content: string }[];
}): string {
  const body = input.files
    .map((file) => `<file path="${file.path}">${file.content}</file>`)
    .join('');
  return `<boltArtifact id="${input.artifactId}" title="${input.title}">${body}</boltArtifact>`;
}

function fakeLanguageOf(filePath: string): string {
  return filePath.endsWith('.tsx') ? 'typescript' : 'plaintext';
}

/** A revision store whose S3 bucket is unreachable. */
class UnavailableRevisionStore extends InMemoryRevisionStore {
  override async loadRevisionFiles(_input: {
    projectId: string;
    revisionId: string;
  }): Promise<RevisionFile[]> {
    throw new Error('S3 request timed out.');
  }
}

function createService(revisionStore: InMemoryRevisionStore = new InMemoryRevisionStore()) {
  const repositories = createInMemoryPlansModuleRepositories();
  const service = new CodeGenerationReadService({
    codeGenerationsRepository: repositories.codeGenerationsRepository,
    planRepository: repositories.planRepository,
    generationStartRepository: repositories.generationStartRepository,
    revisionStore,
    serializeFilesAsBoltArtifactXml: fakeSerializeFilesAsBoltArtifactXml,
    getLanguageFromFilePath: fakeLanguageOf,
    // Legacy hydrate with S3 not configured returns the row as stored.
    hydrateCodeGenerationArtifact: async (record) => record,
  });
  return { service, store: repositories.store, revisionStore };
}

/** A project whose HEAD is a repair revision on top of the create revision. */
async function seedProjectWithRepairedHead(
  store: ReturnType<typeof createService>['store'],
  revisionStore: InMemoryRevisionStore
) {
  const plan = store.addPlan({ userId: ownerId });
  const project = store.addProject({ userId: ownerId, name: 'Todo app', originPlanId: plan.id });
  await revisionStore.commitRevision({
    projectId: project.id,
    turnId: 'turn-create',
    parentRevisionId: null,
    source: 'create',
    techStack: 'reactjs',
    title: 'Todo app',
    files: [{ path: 'src/App.tsx', content: 'export default () => <h1>Broken</h1' }],
  });
  const repaired = await revisionStore.commitRevision({
    projectId: project.id,
    turnId: 'turn-repair',
    parentRevisionId: revisionStore.headRevisionIdByProject.get(project.id)!,
    source: 'repair',
    techStack: 'reactjs',
    title: 'Todo app',
    files: [{ path: 'src/App.tsx', content: 'export default () => <h1>Fixed</h1>' }],
  });
  project.headRevisionId = repaired.revisionId;
  return { plan, project, headRevisionId: repaired.revisionId };
}

type ReadBody = {
  codeGeneration: {
    id: string;
    files: unknown;
    artifactXml: string | null;
    projectId: string | null;
    turnId: string | null;
  } | null;
};

describe('CodeGenerationReadService', () => {
  // TP16 (R13, E12)
  test('TP16 a generation with a project head returns the head files and Bolt XML built from them', async () => {
    // Arrange
    const { service, store, revisionStore } = createService();
    const { plan, project } = await seedProjectWithRepairedHead(store, revisionStore);
    const record = store.addCodeGeneration({
      planId: plan.id,
      status: 'completed',
      projectId: project.id,
      turnId: 'turn-create',
      artifactXml: '<boltArtifact>pre-repair</boltArtifact>',
      files: [{ path: 'src/App.tsx', content: 'export default () => <h1>Broken</h1' }],
    });

    // Act
    const body = (await service.getCodeGenerationForUser({
      userId: ownerId,
      codeGenerationId: record.id,
    })) as ReadBody;

    // Assert
    const headFiles = [
      {
        path: 'src/App.tsx',
        content: 'export default () => <h1>Fixed</h1>',
        language: 'typescript',
      },
    ];
    expect(body.codeGeneration!.files).toEqual(headFiles);
    expect(body.codeGeneration!.artifactXml).toBe(
      fakeSerializeFilesAsBoltArtifactXml({
        artifactId: record.id,
        title: project.name,
        files: headFiles,
      })
    );
    expect(body.codeGeneration!.projectId).toBe(project.id);
    expect(body.codeGeneration!.turnId).toBe('turn-create');
  });

  // TP17 (R13, E13)
  test('TP17 a revision store that is down falls back to the legacy artifact', async () => {
    // Arrange
    const { service, store, revisionStore } = createService(new UnavailableRevisionStore());
    const { plan, project } = await seedProjectWithRepairedHead(store, revisionStore);
    const record = store.addCodeGeneration({
      planId: plan.id,
      status: 'completed',
      projectId: project.id,
      artifactXml: '<boltArtifact>legacy</boltArtifact>',
    });

    // Act
    const body = (await service.getCodeGenerationForUser({
      userId: ownerId,
      codeGenerationId: record.id,
    })) as ReadBody;

    // Assert
    expect(body.codeGeneration!.id).toBe(record.id);
    expect(body.codeGeneration!.artifactXml).toBe('<boltArtifact>legacy</boltArtifact>');
  });

  test('TP17 a generation without a project is hydrated from its legacy artifact as today', async () => {
    // Arrange
    const { service, store } = createService();
    const plan = store.addPlan({ userId: ownerId });
    const record = store.addCodeGeneration({
      planId: plan.id,
      status: 'completed',
      artifactXml: '<boltArtifact>legacy</boltArtifact>',
    });

    // Act
    const body = (await service.getCodeGenerationForUser({
      userId: ownerId,
      codeGenerationId: record.id,
    })) as ReadBody;

    // Assert
    expect(body.codeGeneration!.artifactXml).toBe('<boltArtifact>legacy</boltArtifact>');
    expect(body.codeGeneration!.projectId).toBeNull();
  });

  // TP25 (R13, Q5) — edge case from edge-case-finder
  test("TP25 a failed generation in a reused project returns its own legacy artifact, not a later generation's head", async () => {
    // Arrange
    const { service, store, revisionStore } = createService();
    const { plan, project } = await seedProjectWithRepairedHead(store, revisionStore);
    const failed = store.addCodeGeneration({
      planId: plan.id,
      status: 'failed',
      projectId: project.id,
      turnId: 'turn-failed',
      artifactXml: null,
      files: null,
    });

    // Act
    const body = (await service.getCodeGenerationForUser({
      userId: ownerId,
      codeGenerationId: failed.id,
    })) as ReadBody;

    // Assert
    expect(body.codeGeneration!.id).toBe(failed.id);
    expect(body.codeGeneration!.artifactXml).toBeNull();
    expect(body.codeGeneration!.files).toBeNull();
  });
});
