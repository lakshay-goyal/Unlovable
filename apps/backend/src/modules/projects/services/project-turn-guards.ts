// Built by spec 11 of feature 001-architecture-revamp: guards shared by the edit and revert flows.
import { isTechStack, type TechStack } from '@repo/types';

import { ConflictError, InternalServerError, NotFoundError } from '../../../errors/api-error';
import type {
  ProjectForTurnRow,
  ProjectTurnsRepository,
} from '../repositories/project-turns.repository';

/** A project that has code: its HEAD revision and tech stack are known. */
export type ProjectWithHead = ProjectForTurnRow & { headRevisionId: string; techStack: TechStack };

export const ACTIVE_TURN_CONFLICT_MESSAGE =
  'The project already has a change in progress. Wait for it to finish.';

/** Only the owner sees the project; archived, missing and foreign projects look the same (404). */
export async function requireOwnedProjectForTurns(
  repository: ProjectTurnsRepository,
  input: { userId: string; projectId: string }
): Promise<ProjectForTurnRow> {
  const project = await repository.findOwnedProjectForTurns({
    userId: input.userId,
    projectId: input.projectId,
  });
  if (!project) {
    throw new NotFoundError('Project not found.');
  }
  return project;
}

/** An edit or revert changes existing code, so the first generation must have finished (409). */
export function assertProjectHasHeadRevision(project: ProjectForTurnRow): ProjectWithHead {
  const { headRevisionId, techStack } = project;
  if (!headRevisionId) {
    throw new ConflictError(
      'The project has no code yet. Wait for the first generation to finish.'
    );
  }
  if (!isTechStack(techStack)) {
    throw new InternalServerError(`Project ${project.id} has an unknown tech stack.`);
  }
  return { ...project, headRevisionId, techStack };
}
