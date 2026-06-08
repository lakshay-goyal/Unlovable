import type { RequestHandler } from 'express';

import ResponseWriter from '../../../http/response-writer';

export const getHealth: RequestHandler = (_request, response) => {
  ResponseWriter.success(response, { ok: true }, 'Backend is healthy.');
};
