import cors from 'cors';
import express, {
  type ErrorRequestHandler,
  type RequestHandler,
} from 'express';

import { env } from './config/env';
import { ApiError } from './errors/api-error';
import ResponseWriter from './http/response-writer';
import { authRouter } from './modules/auth/routes/auth.routes';
import { healthRouter } from './modules/health/routes/health.routes';
import { plansRouter } from './modules/plans/routes/plans.routes';

const corsMiddleware = cors({
  credentials: true,
  origin(origin, callback) {
    if (!origin || env.allowedOrigins.includes(origin)) {
      callback(null, true);
      return;
    }

    callback(new Error(`Origin ${origin} is not allowed by CORS.`));
  },
});

const notFoundHandler: RequestHandler = (_request, response) => {
  ResponseWriter.notFound(response, 'Route not found.');
};

const errorHandler: ErrorRequestHandler = (
  error,
  _request,
  response,
  _next
) => {
  if (error instanceof ApiError) {
    if (error.statusCode === 400) {
      if ('errors' in error && Array.isArray(error.errors)) {
        ResponseWriter.badRequest(
          response,
          `${error.message}: ${error.errors.map((e) => `${e.field} - ${e.message}`).join(', ')}`
        );
      } else {
        ResponseWriter.badRequest(response, error.message);
      }
      return;
    }

    if (error.statusCode === 401) {
      ResponseWriter.unauthorized(response, error.message);
      return;
    }

    if (error.statusCode === 403) {
      ResponseWriter.forbidden(response, error.message);
      return;
    }

    if (error.statusCode === 404) {
      ResponseWriter.notFound(response, error.message);
      return;
    }

    if (error.statusCode === 409) {
      ResponseWriter.error(response, 409, error.message);
      return;
    }

    if (error.statusCode === 503) {
      ResponseWriter.serviceUnavailable(response, error.message);
      return;
    }

    ResponseWriter.error(response, error.statusCode, error.message);
    return;
  }

  const message =
    error instanceof Error ? error.message : 'Backend request failed.';

  ResponseWriter.internalServerError(response, message);
};

function createApp() {
  const app = express();

  app.use(corsMiddleware);
  app.use(authRouter);
  app.use(express.json());
  app.use(healthRouter);
  app.use(plansRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export function startServer() {
  const app = createApp();

  return app.listen(env.port);
}
