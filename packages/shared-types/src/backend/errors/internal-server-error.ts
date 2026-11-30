import { ApiError } from './api-error-base';

export class InternalServerError extends ApiError {
  constructor(message = 'Internal Server Error') {
    super(message, 500, false);
  }
}
