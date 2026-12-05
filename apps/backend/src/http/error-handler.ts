import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';

import { ApiError, ValidationError, TooManyRequestsError } from '../errors/api-error';

import ResponseWriter from './response-writer';

import type { ErrorRequestHandler, RequestHandler } from 'express';

export const notFoundHandler: RequestHandler = (_request, response) => {
  ResponseWriter.notFound(response, 'Route not found.');
};

/** express.json() marks a body it cannot parse with this type. */
function isJsonBodyParseError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { type?: unknown }).type === 'entity.parse.failed'
  );
}

/** express.json() rejects a body over its `limit` with this type. */
function isBodyTooLargeError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { type?: unknown }).type === 'entity.too.large'
  );
}

/** Sent for every unexpected error: raw messages (drizzle includes the SQL and its params) stay in the logs. */
const INTERNAL_SERVER_ERROR_MESSAGE = 'Internal server error.';

export const errorHandler: ErrorRequestHandler = (error, request, response, _next) => {
  if (isJsonBodyParseError(error)) {
    ResponseWriter.badRequest(response, 'The request body is not valid JSON.');
    return;
  }

  if (isBodyTooLargeError(error)) {
    ResponseWriter.error(response, 413, 'The request body is too large.');
    return;
  }

  if (error instanceof ApiError) {
    if (error.statusCode === 400) {
      if (error instanceof ValidationError) {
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

    if (error instanceof TooManyRequestsError) {
      // Retry-After must be a whole number of seconds >= 1; a non-finite wait falls back to 60.
      const retryAfterSeconds = Number.isFinite(error.retryAfterSeconds)
        ? Math.max(1, Math.ceil(error.retryAfterSeconds))
        : 60;
      response.setHeader('Retry-After', String(retryAfterSeconds));
      ResponseWriter.error(response, 429, error.message);
      return;
    }

    if (error.statusCode === 503) {
      ResponseWriter.serviceUnavailable(response, error.message);
      return;
    }

    ResponseWriter.error(response, error.statusCode, error.message);
    return;
  }

  logGenerationPipelineEvent('error', 'backend.http.unhandled_error', {
    method: request.method,
    path: request.path,
    errorName: error instanceof Error ? error.name : typeof error,
    error: error instanceof Error ? error.message : String(error),
  });
  ResponseWriter.internalServerError(response, INTERNAL_SERVER_ERROR_MESSAGE);
};
