import { Router } from 'express';

import { asyncHandler, validateRequest } from '../../../middleware';
import { rateLimitRequests } from '../../limits/middleware/rate-limit.middleware';
import { streamProjectEventsController } from '../controllers/project-events.controller';
import {
  ensureProjectPreviewController,
  getProjectPreviewController,
  sendProjectPreviewHeartbeatController,
  stopProjectPreviewController,
} from '../controllers/project-preview.controller';
import {
  getProjectController,
  getProjectRevisionController,
  getProjectRevisionDiffController,
  listProjectRevisionsController,
  listProjectsController,
  listProjectTurnsController,
} from '../controllers/project-read.controller';
import {
  createProjectTurnController,
  revertProjectToRevisionController,
} from '../controllers/project-turns.controller';
import {
  CreateTurnBodySchema,
  ListRevisionsQuerySchema,
  ListTurnsQuerySchema,
  ProjectEventsQuerySchema,
  ProjectIdParamsSchema,
  ProjectRevisionParamsSchema,
} from '../validators/projects.schema';

export const projectsRouter = Router();

projectsRouter.get('/api/projects', asyncHandler(listProjectsController));

projectsRouter.get(
  '/api/projects/:projectId',
  validateRequest(ProjectIdParamsSchema, 'params'),
  asyncHandler(getProjectController)
);

projectsRouter.get(
  '/api/projects/:projectId/turns',
  validateRequest(ProjectIdParamsSchema, 'params'),
  validateRequest(ListTurnsQuerySchema, 'query'),
  asyncHandler(listProjectTurnsController)
);

projectsRouter.get(
  '/api/projects/:projectId/revisions',
  validateRequest(ProjectIdParamsSchema, 'params'),
  validateRequest(ListRevisionsQuerySchema, 'query'),
  asyncHandler(listProjectRevisionsController)
);

projectsRouter.get(
  '/api/projects/:projectId/revisions/:revisionId',
  validateRequest(ProjectRevisionParamsSchema, 'params'),
  asyncHandler(getProjectRevisionController)
);

projectsRouter.get(
  '/api/projects/:projectId/revisions/:revisionId/diff',
  validateRequest(ProjectRevisionParamsSchema, 'params'),
  asyncHandler(getProjectRevisionDiffController)
);

projectsRouter.get(
  '/api/projects/:projectId/events',
  validateRequest(ProjectIdParamsSchema, 'params'),
  validateRequest(ProjectEventsQuerySchema, 'query'),
  asyncHandler(streamProjectEventsController)
);

projectsRouter.post(
  '/api/projects/:projectId/turns',
  rateLimitRequests('turns.create'),
  validateRequest(ProjectIdParamsSchema, 'params'),
  validateRequest(CreateTurnBodySchema, 'body'),
  asyncHandler(createProjectTurnController)
);

projectsRouter.post(
  '/api/projects/:projectId/revisions/:revisionId/revert',
  rateLimitRequests('revisions.revert'),
  validateRequest(ProjectRevisionParamsSchema, 'params'),
  asyncHandler(revertProjectToRevisionController)
);

projectsRouter.get(
  '/api/projects/:projectId/preview',
  validateRequest(ProjectIdParamsSchema, 'params'),
  asyncHandler(getProjectPreviewController)
);

projectsRouter.post(
  '/api/projects/:projectId/preview',
  rateLimitRequests('preview.ensure'),
  validateRequest(ProjectIdParamsSchema, 'params'),
  asyncHandler(ensureProjectPreviewController)
);

projectsRouter.post(
  '/api/projects/:projectId/preview/heartbeat',
  rateLimitRequests('preview.heartbeat'),
  validateRequest(ProjectIdParamsSchema, 'params'),
  asyncHandler(sendProjectPreviewHeartbeatController)
);

projectsRouter.post(
  '/api/projects/:projectId/preview/stop',
  validateRequest(ProjectIdParamsSchema, 'params'),
  asyncHandler(stopProjectPreviewController)
);
