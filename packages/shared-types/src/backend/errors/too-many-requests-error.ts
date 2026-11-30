import { ApiError } from './api-error-base';

export class TooManyRequestsError extends ApiError {
  constructor(
    message = 'Too many requests. Please wait a moment and try again.',
    public readonly retryAfterSeconds = 60
  ) {
    super(message, 429);
  }
}
