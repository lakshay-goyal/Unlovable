import type { RequestHandler } from 'express';
import { auth } from '@repo/auth/server';
import { toNodeHandler } from 'better-auth/node';

const authHandler = toNodeHandler(auth);

export const authRouter: RequestHandler = (request, response, next) => {
  if (!request.url.startsWith('/api/auth')) {
    next();
    return;
  }

  void authHandler(request, response).catch(next);
};
