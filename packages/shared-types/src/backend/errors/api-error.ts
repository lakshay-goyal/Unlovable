export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly isOperational: boolean;

  constructor(message: string, statusCode: number, isOperational = true) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class BadRequestError extends ApiError {
  constructor(message = 'Bad Request') {
    super(message, 400);
  }
}

export class UnauthorizedError extends ApiError {
  constructor(message = 'Unauthorized') {
    super(message, 401);
  }
}

export class ForbiddenError extends ApiError {
  constructor(message = 'Forbidden') {
    super(message, 403);
  }
}

export class NotFoundError extends ApiError {
  constructor(message = 'Not Found') {
    super(message, 404);
  }
}

export class ConflictError extends ApiError {
  constructor(message = 'Conflict') {
    super(message, 409);
  }
}

export class ValidationError extends ApiError {
  public readonly errors: Array<{ field: string; message: string }>;

  constructor(
    message = 'Validation Error',
    errors: Array<{ field: string; message: string }> = []
  ) {
    super(message, 400);
    this.errors = errors;
  }
}

export class ServiceUnavailableError extends ApiError {
  constructor(message = 'Service Unavailable') {
    super(message, 503);
  }
}

export class InternalServerError extends ApiError {
  constructor(message = 'Internal Server Error') {
    super(message, 500, false);
  }
}

export class TooManyRequestsError extends ApiError {
  constructor(
    message = 'Too many requests. Please wait a moment and try again.',
    public readonly retryAfterSeconds = 60
  ) {
    super(message, 429);
  }
}

export class NotImplementedError extends ApiError {
  constructor(message = 'This endpoint is not implemented yet.') {
    super(message, 501);
  }
}
