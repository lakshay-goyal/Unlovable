import { ApiError } from './api-error-base';

export class ServiceUnavailableError extends ApiError {
  constructor(message = 'Service Unavailable') {
    super(message, 503);
  }
}
