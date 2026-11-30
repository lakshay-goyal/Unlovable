export class EditApplyFailedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EditApplyFailedError';
  }
}
