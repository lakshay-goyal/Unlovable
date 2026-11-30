export class InvalidRevisionFilePathError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidRevisionFilePathError';
  }
}
