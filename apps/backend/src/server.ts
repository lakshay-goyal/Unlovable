import cors from 'cors';
import express from 'express';

import { env } from '@repo/utils/config/backend';

import { errorHandler, notFoundHandler } from './http/error-handler';
import { JSON_BODY_LIMIT } from './http/request-limits';
import { authRouter } from './modules/auth/routes/auth.routes';
import { healthRouter } from './modules/health/routes/health.routes';
import { plansRouter } from './modules/plans/routes/plans.routes';
import { projectsRouter } from './modules/projects/routes/projects.routes';

const corsMiddleware = cors({
  credentials: true,
  exposedHeaders: ['Retry-After'],
  origin(origin, callback) {
    if (!origin || env.allowedOrigins.includes(origin)) {
      callback(null, true);
      return;
    }

    callback(new Error(`Origin ${origin} is not allowed by CORS.`));
  },
});

function createApp() {
  const app = express();

  app.use(corsMiddleware);
  app.use(authRouter);
  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.use(healthRouter);
  app.use(plansRouter);
  app.use(projectsRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export function startServer() {
  const app = createApp();

  return app.listen(env.port);
}
