// Controller stubs: built by spec 10 of feature 001-architecture-revamp.
import type { RequestHandler } from 'express';

import { NotImplementedError } from '../../../errors/api-error';
import { notImplementedMessage } from './not-implemented-message';

export const streamProjectEventsController: RequestHandler = async () => {
  throw new NotImplementedError(
    notImplementedMessage('GET /api/projects/:projectId/events', 'spec 10')
  );
};
