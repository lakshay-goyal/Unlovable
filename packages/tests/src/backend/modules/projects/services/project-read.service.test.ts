import { NotFoundError } from 'backend/src/errors/api-error.ts';
import { ProjectReadService } from 'backend/src/modules/projects/services/project-read.service.ts';
import { describe, expect, test } from 'bun:test';

import { InMemoryRevisionStore } from '../../../../project-revisions/testing';
import { InMemoryProjectReadRepository } from '../repositories/__tests__/in-memory-project-read-repository';

import type { PreviewSessionSummary, ProjectSummary, RevisionSummary } from '@repo/shared-types';
import type {
  PreviewSessionRow,
  RevisionRow,
} from '@repo/shared-types/backend/modules/projects/repositories/project-read.repository';
import type { TurnRow } from 'backend/src/modules/projects/repositories/project-read.repository.ts';

const ownerId = 'user-owner';
const strangerId = 'user-stranger';

/** Language lookup the tests control: the service must use it, not its own map. */
function fakeLanguageFromFilePath(filePath: string): string {
  return `lang-of:${filePath.split('.').pop() ?? ''}`;
}

/** Revision store whose stored patch per revision the test sets (the shared fake keeps none). */
class RevisionStoreWithPatches extends InMemoryRevisionStore {
  readonly patchByRevisionId = new Map<string, string>();

  override async loadRevisionPatch(input: {
    projectId: string;
    revisionId: string;
  }): Promise<string | null> {
    const stored = await super.loadRevisionPatch(input);
    return this.patchByRevisionId.get(input.revisionId) ?? stored;
  }
}

function at(minute: number): Date {
  return new Date(Date.UTC(2026, 10, 28, 9, minute, 0));
}

function revisionRow(
  overrides: Partial<RevisionRow> & Pick<RevisionRow, 'id' | 'projectId' | 'number'>
): RevisionRow {
  return {
    parentRevisionId: null,
    turnId: null,
    source: 'create',
    fileCount: 2,
    bytes: 120,
    sha256: `sha-${overrides.id}`,
    buildStatus: 'unknown',
    createdAt: at(overrides.number),
    ...overrides,
  };
}

function turnRow(
  overrides: Partial<TurnRow> & Pick<TurnRow, 'id' | 'projectId' | 'threadId' | 'createdAt'>
): TurnRow {
  return {
    userId: ownerId,
    kind: 'edit',
    status: 'completed',
    jobId: `job-${overrides.id}`,
    userMessage: `message ${overrides.id}`,
    assistantSummary: null,
    planId: null,
    codeGenerationId: null,
    baseRevisionId: null,
    resultRevisionId: null,
    parentTurnId: null,
    repairAttempt: 0,
    turnXmlKey: null,
    failureReason: null,
    errorMessage: null,
    startedAt: null,
    completedAt: null,
    updatedAt: overrides.createdAt,
    ...overrides,
  };
}

function previewRow(
  overrides: Partial<PreviewSessionRow> & Pick<PreviewSessionRow, 'id' | 'projectId' | 'status'>
): PreviewSessionRow {
  return {
    revisionId: null,
    previewUrl: null,
    lastHeartbeatAt: null,
    readyAt: null,
    pausedAt: null,
    errorMessage: null,
    ...overrides,
  };
}

/** Owner has: "Older app" (head r2, ready preview), "Newer app" (no head yet), one archived app. */
function seededRepository(): InMemoryProjectReadRepository {
  const repository = new InMemoryProjectReadRepository();
  repository.projects.push(
    {
      id: 'project-older',
      userId: ownerId,
      name: 'Older app',
      techStack: 'reactjs',
      headRevisionId: 'r2',
      originPlanId: 'plan-1',
      archivedAt: null,
      createdAt: at(1),
      updatedAt: at(10),
    },
    {
      id: 'project-newer',
      userId: ownerId,
      name: 'Newer app',
      techStack: 'nextjs',
      headRevisionId: null,
      originPlanId: null,
      archivedAt: null,
      createdAt: at(2),
      updatedAt: at(20),
    },
    {
      id: 'project-archived',
      userId: ownerId,
      name: 'Archived app',
      techStack: 'reactjs',
      headRevisionId: null,
      originPlanId: null,
      archivedAt: at(30),
      createdAt: at(3),
      updatedAt: at(30),
    },
    {
      id: 'project-stranger',
      userId: strangerId,
      name: 'Stranger app',
      techStack: 'reactjs',
      headRevisionId: null,
      originPlanId: null,
      archivedAt: null,
      createdAt: at(4),
      updatedAt: at(40),
    }
  );
  repository.threads.push(
    { id: 'thread-main', projectId: 'project-older', createdAt: at(1) },
    { id: 'thread-side', projectId: 'project-older', createdAt: at(5) },
    { id: 'thread-newer', projectId: 'project-newer', createdAt: at(2) },
    { id: 'thread-stranger', projectId: 'project-stranger', createdAt: at(4) }
  );
  repository.revisions.push(
    revisionRow({ id: 'r1', projectId: 'project-older', number: 1 }),
    revisionRow({
      id: 'r2',
      projectId: 'project-older',
      number: 2,
      parentRevisionId: 'r1',
      turnId: 'turn-2',
      source: 'edit',
    }),
    revisionRow({ id: 'r-stranger', projectId: 'project-stranger', number: 1 })
  );
  repository.previewSessions.push(
    previewRow({ id: 'preview-stopped', projectId: 'project-older', status: 'stopped' }),
    previewRow({
      id: 'preview-ready',
      projectId: 'project-older',
      status: 'ready',
      revisionId: 'r2',
      previewUrl: 'https://5173-sandbox.e2b.app',
      lastHeartbeatAt: at(11),
      readyAt: at(9),
    })
  );
  return repository;
}

function createService(
  repository = seededRepository(),
  revisionStore: InMemoryRevisionStore = new RevisionStoreWithPatches()
) {
  return new ProjectReadService({
    projectReadRepository: repository,
    revisionStore,
    getLanguageFromFilePath: fakeLanguageFromFilePath,
  });
}

const expectedR2: RevisionSummary = {
  id: 'r2',
  projectId: 'project-older',
  number: 2,
  parentRevisionId: 'r1',
  turnId: 'turn-2',
  source: 'edit',
  fileCount: 2,
  bytes: 120,
  sha256: 'sha-r2',
  buildStatus: 'unknown',
  createdAt: at(2).toISOString(),
};

const expectedReadyPreview: PreviewSessionSummary = {
  id: 'preview-ready',
  projectId: 'project-older',
  revisionId: 'r2',
  status: 'ready',
  previewUrl: 'https://5173-sandbox.e2b.app',
  lastHeartbeatAt: at(11).toISOString(),
  readyAt: at(9).toISOString(),
  pausedAt: null,
  errorMessage: null,
};

describe('project read service', () => {
  // TP12 (R1)
  test("TP12 listing returns only the caller's non-archived projects, newest first, with head number and preview status", async () => {
    const result = await createService().listProjectsForUser(ownerId);

    const expected: ProjectSummary[] = [
      {
        id: 'project-newer',
        name: 'Newer app',
        techStack: 'nextjs',
        headRevisionId: null,
        headRevisionNumber: null,
        activePreviewStatus: null,
        createdAt: at(2).toISOString(),
        updatedAt: at(20).toISOString(),
      },
      {
        id: 'project-older',
        name: 'Older app',
        techStack: 'reactjs',
        headRevisionId: 'r2',
        headRevisionNumber: 2,
        activePreviewStatus: 'ready',
        createdAt: at(1).toISOString(),
        updatedAt: at(10).toISOString(),
      },
    ];
    expect(result).toEqual({ projects: expected });
  });

  // TP13 (R2, E13)
  test('TP13 project detail includes the default thread, head revision and active preview', async () => {
    const result = await createService().getProjectDetailForUser({
      userId: ownerId,
      projectId: 'project-older',
    });

    expect(result).toEqual({
      project: {
        id: 'project-older',
        name: 'Older app',
        techStack: 'reactjs',
        headRevisionId: 'r2',
        headRevisionNumber: 2,
        activePreviewStatus: 'ready',
        createdAt: at(1).toISOString(),
        updatedAt: at(10).toISOString(),
        defaultThreadId: 'thread-main',
        originPlanId: 'plan-1',
        headRevision: expectedR2,
        activePreview: expectedReadyPreview,
      },
    });
  });

  test('TP13 a project whose first generation is still running has null head fields', async () => {
    const result = await createService().getProjectDetailForUser({
      userId: ownerId,
      projectId: 'project-newer',
    });

    expect(result.project.headRevisionId).toBeNull();
    expect(result.project.headRevisionNumber).toBeNull();
    expect(result.project.headRevision).toBeNull();
    expect(result.project.activePreview).toBeNull();
    expect(result.project.defaultThreadId).toBe('thread-newer');
  });

  // TP14 (R3, E9)
  test("TP14 another user's, an archived or a missing project answers Project not found", async () => {
    const service = createService();
    const lookups = [
      () => service.getProjectDetailForUser({ userId: ownerId, projectId: 'project-stranger' }),
      () => service.getProjectDetailForUser({ userId: ownerId, projectId: 'project-archived' }),
      () => service.getProjectDetailForUser({ userId: ownerId, projectId: 'project-missing' }),
      () =>
        service.listTurnsForUser({
          userId: ownerId,
          projectId: 'project-stranger',
          threadId: null,
          limit: 50,
          before: null,
          beforeTurnId: null,
        }),
      () =>
        service.listRevisionsForUser({ userId: ownerId, projectId: 'project-stranger', limit: 50 }),
      () =>
        service.getRevisionFilesForUser({
          userId: ownerId,
          projectId: 'project-stranger',
          revisionId: 'r-stranger',
        }),
      () =>
        service.getRevisionDiffForUser({
          userId: ownerId,
          projectId: 'project-stranger',
          revisionId: 'r-stranger',
        }),
    ];

    for (const lookup of lookups) {
      const error = await lookup().catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(NotFoundError);
      expect((error as NotFoundError).message).toBe('Project not found.');
    }
  });

  // TP15 (R4)
  test('TP15 turns come back oldest first, limited to the newest ones, filtered by thread and before', async () => {
    const repository = seededRepository();
    repository.turns.push(
      turnRow({ id: 't1', projectId: 'project-older', threadId: 'thread-main', createdAt: at(1) }),
      turnRow({ id: 't2', projectId: 'project-older', threadId: 'thread-side', createdAt: at(2) }),
      turnRow({ id: 't3', projectId: 'project-older', threadId: 'thread-main', createdAt: at(3) }),
      turnRow({ id: 't4', projectId: 'project-older', threadId: 'thread-main', createdAt: at(4) }),
      turnRow({
        id: 't-other',
        projectId: 'project-newer',
        threadId: 'thread-newer',
        createdAt: at(5),
      })
    );
    const service = createService(repository);
    const ids = async (input: { threadId: string | null; limit: number; before: string | null }) =>
      (
        await service.listTurnsForUser({
          userId: ownerId,
          projectId: 'project-older',
          beforeTurnId: null,
          ...input,
        })
      ).turns.map((turn) => turn.id);

    expect(await ids({ threadId: null, limit: 50, before: null })).toEqual([
      't1',
      't2',
      't3',
      't4',
    ]);
    expect(await ids({ threadId: null, limit: 2, before: null })).toEqual(['t3', 't4']);
    expect(await ids({ threadId: 'thread-main', limit: 50, before: null })).toEqual([
      't1',
      't3',
      't4',
    ]);
    expect(await ids({ threadId: null, limit: 50, before: at(3).toISOString() })).toEqual([
      't1',
      't2',
    ]);
  });

  test('paging with nextBeforeTurnId returns every turn once, even turns created in the same millisecond', async () => {
    const repository = seededRepository();
    repository.turns.push(
      turnRow({ id: 't1', projectId: 'project-older', threadId: 'thread-main', createdAt: at(1) }),
      turnRow({ id: 't2', projectId: 'project-older', threadId: 'thread-main', createdAt: at(2) }),
      turnRow({ id: 't3', projectId: 'project-older', threadId: 'thread-main', createdAt: at(2) }),
      turnRow({ id: 't4', projectId: 'project-older', threadId: 'thread-main', createdAt: at(3) })
    );
    const service = createService(repository);
    const pages: string[][] = [];
    let beforeTurnId: string | null = null;

    for (let page = 0; page < 5; page += 1) {
      const result = await service.listTurnsForUser({
        userId: ownerId,
        projectId: 'project-older',
        threadId: null,
        limit: 2,
        before: null,
        beforeTurnId,
      });
      pages.push(result.turns.map((turn) => turn.id));
      beforeTurnId = result.nextBeforeTurnId;
      if (beforeTurnId === null) break;
    }

    expect(pages).toEqual([
      ['t3', 't4'],
      ['t1', 't2'],
    ]);
  });

  test('a page shorter than the limit has no next page', async () => {
    const repository = seededRepository();
    repository.turns.push(
      turnRow({ id: 't1', projectId: 'project-older', threadId: 'thread-main', createdAt: at(1) })
    );

    const result = await createService(repository).listTurnsForUser({
      userId: ownerId,
      projectId: 'project-older',
      threadId: null,
      limit: 2,
      before: null,
      beforeTurnId: null,
    });

    expect(result).toMatchObject({ nextBeforeTurnId: null });
    expect(result.turns.map((turn) => turn.id)).toEqual(['t1']);
  });

  test('a beforeTurnId from another project returns an empty page', async () => {
    const repository = seededRepository();
    repository.turns.push(
      turnRow({ id: 't1', projectId: 'project-older', threadId: 'thread-main', createdAt: at(1) }),
      turnRow({
        id: 't-other',
        projectId: 'project-newer',
        threadId: 'thread-newer',
        createdAt: at(5),
      })
    );

    const result = await createService(repository).listTurnsForUser({
      userId: ownerId,
      projectId: 'project-older',
      threadId: null,
      limit: 50,
      before: null,
      beforeTurnId: 't-other',
    });

    expect(result).toEqual({ turns: [], nextBeforeTurnId: null });
  });

  test('TP15 a turn is mapped to its summary with ISO dates', async () => {
    const repository = seededRepository();
    repository.turns.push(
      turnRow({
        id: 't1',
        projectId: 'project-older',
        threadId: 'thread-main',
        createdAt: at(1),
        startedAt: at(2),
        status: 'failed',
        failureReason: 'llm_timeout',
        errorMessage: 'The model took too long.',
        resultRevisionId: null,
        baseRevisionId: 'r1',
      })
    );

    const result = await createService(repository).listTurnsForUser({
      userId: ownerId,
      projectId: 'project-older',
      threadId: null,
      limit: 50,
      before: null,
      beforeTurnId: null,
    });

    expect(result.turns).toEqual([
      {
        id: 't1',
        projectId: 'project-older',
        threadId: 'thread-main',
        kind: 'edit',
        status: 'failed',
        userMessage: 'message t1',
        assistantSummary: null,
        baseRevisionId: 'r1',
        resultRevisionId: null,
        parentTurnId: null,
        repairAttempt: 0,
        failureReason: 'llm_timeout',
        errorMessage: 'The model took too long.',
        createdAt: at(1).toISOString(),
        startedAt: at(2).toISOString(),
        completedAt: null,
      },
    ]);
  });

  test('TP15 a limit above 100 is clamped to 100 turns', async () => {
    const repository = seededRepository();
    for (let index = 0; index < 120; index += 1) {
      repository.turns.push(
        turnRow({
          id: `t${index}`,
          projectId: 'project-older',
          threadId: 'thread-main',
          createdAt: new Date(at(0).getTime() + index * 1000),
        })
      );
    }

    const result = await createService(repository).listTurnsForUser({
      userId: ownerId,
      projectId: 'project-older',
      threadId: null,
      limit: 1000,
      before: null,
      beforeTurnId: null,
    });

    expect(result.turns).toHaveLength(100);
    expect(result.turns[0]?.id).toBe('t20');
    expect(result.turns.at(-1)?.id).toBe('t119');
  });

  // TP16 (R5)
  test('TP16 revisions come back newest number first, limited', async () => {
    const repository = seededRepository();
    repository.revisions.push(
      revisionRow({ id: 'r3', projectId: 'project-older', number: 3, parentRevisionId: 'r2' })
    );
    const service = createService(repository);

    const all = await service.listRevisionsForUser({
      userId: ownerId,
      projectId: 'project-older',
      limit: 50,
    });
    const newestTwo = await service.listRevisionsForUser({
      userId: ownerId,
      projectId: 'project-older',
      limit: 2,
    });

    expect(all.revisions.map((revision) => revision.number)).toEqual([3, 2, 1]);
    expect(newestTwo.revisions.map((revision) => revision.number)).toEqual([3, 2]);
    expect(all.revisions[1]).toEqual(expectedR2);
  });

  // TP17 (R6)
  test('TP17 revision files are loaded from the revision store, sorted by path, with injected languages', async () => {
    const revisionStore = new RevisionStoreWithPatches();
    const committed = await revisionStore.commitRevision({
      projectId: 'project-older',
      turnId: 'turn-1',
      parentRevisionId: null,
      source: 'create',
      techStack: 'reactjs',
      title: 'First version',
      files: [
        { path: 'src/main.tsx', content: 'render()' },
        { path: 'index.html', content: '<div id="root"></div>' },
        { path: 'src/App.css', content: 'body {}' },
      ],
    });
    const repository = seededRepository();
    repository.revisions.push(
      revisionRow({ id: committed.revisionId, projectId: 'project-older', number: 7 })
    );

    const result = await createService(repository, revisionStore).getRevisionFilesForUser({
      userId: ownerId,
      projectId: 'project-older',
      revisionId: committed.revisionId,
    });

    expect(result.revision.id).toBe(committed.revisionId);
    expect(result.revision.number).toBe(7);
    expect(result.files).toEqual([
      { path: 'index.html', content: '<div id="root"></div>', language: 'lang-of:html' },
      { path: 'src/App.css', content: 'body {}', language: 'lang-of:css' },
      { path: 'src/main.tsx', content: 'render()', language: 'lang-of:tsx' },
    ]);
  });

  // TP18 (R7, E12)
  test('TP18 a child revision returns its stored patch and a root revision returns null', async () => {
    const revisionStore = new RevisionStoreWithPatches();
    const root = await revisionStore.commitRevision({
      projectId: 'project-older',
      turnId: 'turn-1',
      parentRevisionId: null,
      source: 'create',
      techStack: 'reactjs',
      title: 'First version',
      files: [{ path: 'src/App.tsx', content: 'v1' }],
    });
    const child = await revisionStore.commitRevision({
      projectId: 'project-older',
      turnId: 'turn-2',
      parentRevisionId: root.revisionId,
      source: 'edit',
      techStack: 'reactjs',
      title: 'Second version',
      files: [{ path: 'src/App.tsx', content: 'v2' }],
    });
    const patch = '--- a/src/App.tsx\n+++ b/src/App.tsx\n@@ -1 +1 @@\n-v1\n+v2\n';
    revisionStore.patchByRevisionId.set(child.revisionId, patch);
    const repository = seededRepository();
    repository.revisions.push(
      revisionRow({ id: root.revisionId, projectId: 'project-older', number: 5 }),
      revisionRow({
        id: child.revisionId,
        projectId: 'project-older',
        number: 6,
        parentRevisionId: root.revisionId,
      })
    );
    const service = createService(repository, revisionStore);

    const childDiff = await service.getRevisionDiffForUser({
      userId: ownerId,
      projectId: 'project-older',
      revisionId: child.revisionId,
    });
    const rootDiff = await service.getRevisionDiffForUser({
      userId: ownerId,
      projectId: 'project-older',
      revisionId: root.revisionId,
    });

    expect(childDiff).toEqual({ revisionId: child.revisionId, patch });
    expect(rootDiff).toEqual({ revisionId: root.revisionId, patch: null });
  });

  // TP19 (R8, E11)
  test('TP19 a revision of another project answers Revision not found', async () => {
    const repository = seededRepository();
    repository.projects.push({
      id: 'project-b',
      userId: ownerId,
      name: 'Project B',
      techStack: 'reactjs',
      headRevisionId: 'r-b',
      originPlanId: null,
      archivedAt: null,
      createdAt: at(1),
      updatedAt: at(1),
    });
    repository.revisions.push(revisionRow({ id: 'r-b', projectId: 'project-b', number: 1 }));
    const service = createService(repository);

    for (const lookup of [
      () =>
        service.getRevisionFilesForUser({
          userId: ownerId,
          projectId: 'project-older',
          revisionId: 'r-b',
        }),
      () =>
        service.getRevisionDiffForUser({
          userId: ownerId,
          projectId: 'project-older',
          revisionId: 'r-b',
        }),
    ]) {
      const error = await lookup().catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(NotFoundError);
      expect((error as NotFoundError).message).toBe('Revision not found.');
    }
  });
});
