export class EmptyRevisionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmptyRevisionError';
  }
}
