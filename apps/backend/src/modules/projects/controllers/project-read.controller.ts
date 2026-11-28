// Controller stubs: built by spec 10 of feature 001-architecture-revamp.
import type { RequestHandler } from 'express';

import { NotImplementedError } from '../../../errors/api-error';
import { notImplementedMessage } from './not-implemented-message';

export const listProjectsController: RequestHandler = async () => {
  throw new NotImplementedError(notImplementedMessage('GET /api/projects', 'spec 10'));
};

export const getProjectController: RequestHandler = async () => {
  throw new NotImplementedError(notImplementedMessage('GET /api/projects/:projectId', 'spec 10'));
};

export const listProjectTurnsController: RequestHandler = async () => {
  throw new NotImplementedError(
    notImplementedMessage('GET /api/projects/:projectId/turns', 'spec 10')
  );
};

export const listProjectRevisionsController: RequestHandler = async () => {
  throw new NotImplementedError(
    notImplementedMessage('GET /api/projects/:projectId/revisions', 'spec 10')
  );
};

export const getProjectRevisionController: RequestHandler = async () => {
  throw new NotImplementedError(
    notImplementedMessage('GET /api/projects/:projectId/revisions/:revisionId', 'spec 10')
  );
};

export const getProjectRevisionDiffController: RequestHandler = async () => {
  throw new NotImplementedError(
    notImplementedMessage('GET /api/projects/:projectId/revisions/:revisionId/diff', 'spec 10')
  );
};
