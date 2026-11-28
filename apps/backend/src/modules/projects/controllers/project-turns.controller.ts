// Built by spec 11 of feature 001-architecture-revamp: ask for a change, or go back to a revision.
import type { Request, Response } from 'express';
import type { z } from 'zod';

import ResponseWriter from '../../../http/response-writer';
import { requireSessionUserId } from '../../../utils/require-session-user';
import { projectRevertService } from '../services/project-revert.service';
import { projectTurnsService } from '../services/project-turns.service';
import type {
  CreateTurnBodySchema,
  ProjectIdParamsSchema,
  ProjectRevisionParamsSchema,
} from '../validators/projects.schema';

type ProjectIdParams = z.infer<typeof ProjectIdParamsSchema>;
type ProjectRevisionParams = z.infer<typeof ProjectRevisionParamsSchema>;
type CreateTurnBody = z.infer<typeof CreateTurnBodySchema>;

export async function createProjectTurnController(
  request: Request,
  response: Response
): Promise<Response> {
  const userId = await requireSessionUserId(request);
  const { projectId } = request.params as ProjectIdParams;
  const body = request.body as CreateTurnBody;

  const data = await projectTurnsService.createEditTurnForUser({
    userId,
    projectId,
    message: body.message,
    threadId: body.threadId ?? null,
  });

  return ResponseWriter.accepted(response, data, 'Change request queued.');
}

export async function revertProjectToRevisionController(
  request: Request,
  response: Response
): Promise<Response> {
  const userId = await requireSessionUserId(request);
  const { projectId, revisionId } = request.params as ProjectRevisionParams;

  const data = await projectRevertService.revertProjectToRevisionForUser({
    userId,
    projectId,
    revisionId,
  });

  return ResponseWriter.accepted(response, data, 'Revert committed.');
}
