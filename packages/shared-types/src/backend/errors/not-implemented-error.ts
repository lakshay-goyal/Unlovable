import { ApiError } from './api-error-base';

export class NotImplementedError extends ApiError {
  constructor(message = 'This endpoint is not implemented yet.') {
    super(message, 501);
  }
}
