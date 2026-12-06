// Review 10 F4 and F5: unknown tech stacks are not passed off as valid, and the service alone
// owns the default list limit.
// Review 10 F4 and F5: unknown tech stacks are not passed off as valid, and the service alone
// owns the default list limit.
// Review 10 F4 and F5: unknown tech stacks are not passed off as valid, and the service alone
// owns the default list limit.
// Review 10 F4 and F5: unknown tech stacks are not passed off as valid, and the service alone
// owns the default list limit.
import { InternalServerError } from 'backend/src/errors/api-error.ts';
import { ProjectReadService } from 'backend/src/modules/projects/services/project-read.service.ts';
import { describe, expect, test } from 'bun:test';

import { InMemoryRevisionStore } from '../../../../project-revisions/testing';
import { InMemoryProjectReadRepository } from '../repositories/__tests__/in-memory-project-read-repository';

import type { TurnRow } from 'backend/src/modules/projects/repositories/project-read.repository.ts';

const ownerId = 'user-owner';
const projectId = 'project-1';

function createService(techStack: string) {
  const repository = new InMemoryProjectReadRepository();
  repository.projects.push({
    id: projectId,
    userId: ownerId,
    name: 'P',
    techStack,
    headRevisionId: null,
    originPlanId: null,
    archivedAt: null,
    createdAt: new Date('2026-11-28T09:00:00.000Z'),
    updatedAt: new Date('2026-11-28T09:00:00.000Z'),
  });
  const service = new ProjectReadService({
    projectReadRepository: repository,
    revisionStore: new InMemoryRevisionStore(),
    getLanguageFromFilePath: () => 'text',
  });
  return { repository, service };
}

describe('project read service guards', () => {
  test('a project row with an unknown tech stack fails with InternalServerError', async () => {
    const { service } = createService('cobol');

    const error = await service.listProjectsForUser(ownerId).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(InternalServerError);
  });

  test('a known tech stack is returned as stored', async () => {
    const { service } = createService('reactjs');

    const data = await service.listProjectsForUser(ownerId);

    expect(data.projects.map((summary) => summary.techStack)).toEqual(['reactjs']);
  });

  test('without a limit the service returns the newest 50 turns', async () => {
    const { repository, service } = createService('reactjs');
    for (let index = 0; index < 60; index += 1) {
      const createdAt = new Date(Date.UTC(2026, 10, 28, 9, index));
      const row: TurnRow = {
        id: `t${index}`,
        projectId,
        threadId: 'thread-main',
        userId: ownerId,
        kind: 'edit',
        status: 'completed',
        jobId: `job-t${index}`,
        userMessage: 'm',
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
        createdAt,
        startedAt: null,
        completedAt: null,
        updatedAt: createdAt,
      };
      repository.turns.push(row);
    }

    const data = await service.listTurnsForUser({
      userId: ownerId,
      projectId,
      threadId: null,
      limit: null,
      before: null,
      beforeTurnId: null,
    });

    expect(data.turns).toHaveLength(50);
    expect(data.turns.at(-1)?.id).toBe('t59');
  });
});
