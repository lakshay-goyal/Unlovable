import ResponseWriter from '../../../http/response-writer';
import { requireSessionUserId } from '../../../utils/require-session-user';
import { projectReadService, type ProjectReadService } from '../services/project-read.service';

import type { ReadSessionUserId } from '@repo/shared-types/backend/modules/projects/controllers/project-read.controller';
import type {
  ListRevisionsQuery,
  ListTurnsQuery,
  ProjectIdParams,
  ProjectRevisionParams,
} from '@repo/validation-schemas/backend/projects';
import type { RequestHandler } from 'express';

/** One controller per read route: who is the user, call one service method, write the response. */
export function createProjectReadControllers(
  service: ProjectReadService,
  readUserId: ReadSessionUserId = requireSessionUserId
) {
  const listProjectsController: RequestHandler = async (request, response) => {
    const userId = await readUserId(request);
    const data = await service.listProjectsForUser(userId);
    ResponseWriter.success(response, data, 'Projects loaded.');
  };

  const getProjectController: RequestHandler = async (request, response) => {
    const userId = await readUserId(request);
    const data = await service.getProjectDetailForUser({
      userId,
      projectId: (request.params as ProjectIdParams).projectId,
    });
    ResponseWriter.success(response, data, 'Project loaded.');
  };

  const listProjectTurnsController: RequestHandler = async (request, response) => {
    const userId = await readUserId(request);
    const query = request.query as ListTurnsQuery;
    const data = await service.listTurnsForUser({
      userId,
      projectId: (request.params as ProjectIdParams).projectId,
      threadId: query.threadId ?? null,
      limit: query.limit ?? null,
      before: query.before ?? null,
      beforeTurnId: query.beforeTurnId ?? null,
    });
    ResponseWriter.success(response, data, 'Turns loaded.');
  };

  const listProjectRevisionsController: RequestHandler = async (request, response) => {
    const userId = await readUserId(request);
    const query = request.query as ListRevisionsQuery;
    const data = await service.listRevisionsForUser({
      userId,
      projectId: (request.params as ProjectIdParams).projectId,
      limit: query.limit ?? null,
    });
    ResponseWriter.success(response, data, 'Revisions loaded.');
  };

  const getProjectRevisionController: RequestHandler = async (request, response) => {
    const userId = await readUserId(request);
    const { projectId, revisionId } = request.params as ProjectRevisionParams;
    const data = await service.getRevisionFilesForUser({ userId, projectId, revisionId });
    ResponseWriter.success(response, data, 'Revision loaded.');
  };

  const getProjectRevisionDiffController: RequestHandler = async (request, response) => {
    const userId = await readUserId(request);
    const { projectId, revisionId } = request.params as ProjectRevisionParams;
    const data = await service.getRevisionDiffForUser({ userId, projectId, revisionId });
    ResponseWriter.success(response, data, 'Revision diff loaded.');
  };

  return {
    listProjectsController,
    getProjectController,
    listProjectTurnsController,
    listProjectRevisionsController,
    getProjectRevisionController,
    getProjectRevisionDiffController,
  };
}

export const {
  listProjectsController,
  getProjectController,
  listProjectTurnsController,
  listProjectRevisionsController,
  getProjectRevisionController,
  getProjectRevisionDiffController,
} = createProjectReadControllers(projectReadService);
