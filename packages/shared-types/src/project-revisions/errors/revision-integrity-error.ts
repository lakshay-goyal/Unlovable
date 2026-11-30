export class RevisionIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RevisionIntegrityError';
  }
}
