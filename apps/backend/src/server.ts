import cors from "cors";
import express, {
  type ErrorRequestHandler,
  type RequestHandler,
} from "express";

import { env } from "./config/env";
import ResponseWriter from "./http/response-writer";
import { authRouter } from "./modules/auth/routes/auth.routes";
import { healthRouter } from "./modules/health/routes/health.routes";
import { plansRouter } from "./modules/plans/routes/plans.routes";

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
  ResponseWriter.notFound(response, "Route not found.");
};

const errorHandler: ErrorRequestHandler = (
  error,
  _request,
  response,
  _next,
) => {
  const message =
    error instanceof Error ? error.message : "Backend request failed.";

  ResponseWriter.internalServerError(response, message);
};

export function createApp() {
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

  return app.listen(env.port, () => {
    console.log(`Backend listening on http://localhost:${env.port}`);
  });
}
