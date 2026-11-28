// Controller stubs: built by spec 12 of feature 001-architecture-revamp.
import type { RequestHandler } from 'express';

import { NotImplementedError } from '../../../errors/api-error';
import { notImplementedMessage } from './not-implemented-message';

export const getProjectPreviewController: RequestHandler = async () => {
  throw new NotImplementedError(
    notImplementedMessage('GET /api/projects/:projectId/preview', 'spec 12')
  );
};

export const ensureProjectPreviewController: RequestHandler = async () => {
  throw new NotImplementedError(
    notImplementedMessage('POST /api/projects/:projectId/preview', 'spec 12')
  );
};

export const sendProjectPreviewHeartbeatController: RequestHandler = async () => {
  throw new NotImplementedError(
    notImplementedMessage('POST /api/projects/:projectId/preview/heartbeat', 'spec 12')
  );
};

export const stopProjectPreviewController: RequestHandler = async () => {
  throw new NotImplementedError(
    notImplementedMessage('POST /api/projects/:projectId/preview/stop', 'spec 12')
  );
};
