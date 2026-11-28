// HTTP handlers for a project's preview (spec 12): read the request, call one service
// method, answer through ResponseWriter. Registered by routes/projects.routes.ts.
import type { Request, RequestHandler } from 'express';

import ResponseWriter from '../../../http/response-writer';
import { requireSessionUserId } from '../../../utils/require-session-user';
import {
  type ProjectPreviewService,
  projectPreviewService,
} from '../services/project-preview.service';
import type { ProjectIdParamsSchema } from '../validators/projects.schema';
import type { z } from 'zod';

type ProjectIdParams = z.infer<typeof ProjectIdParamsSchema>;

export function createProjectPreviewControllers(
  service: ProjectPreviewService,
  readUserId: (request: Request) => Promise<string> = requireSessionUserId
): {
  getProjectPreviewController: RequestHandler;
  ensureProjectPreviewController: RequestHandler;
  sendProjectPreviewHeartbeatController: RequestHandler;
  stopProjectPreviewController: RequestHandler;
} {
  return {
    getProjectPreviewController: async (request, response) => {
      const userId = await readUserId(request);
      const { projectId } = request.params as unknown as ProjectIdParams;
      const data = await service.getProjectPreview({ userId, projectId });
      ResponseWriter.success(response, data, 'Preview loaded.');
    },

    ensureProjectPreviewController: async (request, response) => {
      const userId = await readUserId(request);
      const { projectId } = request.params as unknown as ProjectIdParams;
      const result = await service.ensureProjectPreview({ userId, projectId });
      if (result.httpStatus === 200) {
        ResponseWriter.success(response, result.data, 'Preview is ready.');
        return;
      }
      ResponseWriter.accepted(response, result.data, 'Preview is being prepared.');
    },

    sendProjectPreviewHeartbeatController: async (request, response) => {
      const userId = await readUserId(request);
      const { projectId } = request.params as unknown as ProjectIdParams;
      const data = await service.recordProjectPreviewHeartbeat({ userId, projectId });
      ResponseWriter.success(response, data, 'Heartbeat recorded.');
    },

    stopProjectPreviewController: async (request, response) => {
      const userId = await readUserId(request);
      const { projectId } = request.params as unknown as ProjectIdParams;
      const data = await service.stopProjectPreview({ userId, projectId });
      ResponseWriter.accepted(response, data, 'Preview stop requested.');
    },
  };
}

export const {
  getProjectPreviewController,
  ensureProjectPreviewController,
  sendProjectPreviewHeartbeatController,
  stopProjectPreviewController,
} = createProjectPreviewControllers(projectPreviewService);
