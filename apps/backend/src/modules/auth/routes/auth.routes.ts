import { toNodeHandler } from 'better-auth/node';

import { auth } from '@repo/auth/server';

import type { RequestHandler } from 'express';

const authHandler = toNodeHandler(auth);

export const authRouter: RequestHandler = (request, response, next) => {
  if (!request.url.startsWith('/api/auth')) {
    next();
    return;
  }

  void authHandler(request, response).catch(next);
};
