// Controller stubs: built by spec 11 of feature 001-architecture-revamp.
import type { RequestHandler } from 'express';

import { NotImplementedError } from '../../../errors/api-error';
import { notImplementedMessage } from './not-implemented-message';

export const createProjectTurnController: RequestHandler = async () => {
  throw new NotImplementedError(
    notImplementedMessage('POST /api/projects/:projectId/turns', 'spec 11')
  );
};

export const revertProjectToRevisionController: RequestHandler = async () => {
  throw new NotImplementedError(
    notImplementedMessage('POST /api/projects/:projectId/revisions/:revisionId/revert', 'spec 11')
  );
};
