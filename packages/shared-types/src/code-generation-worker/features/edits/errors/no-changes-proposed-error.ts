export class NoChangesProposedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NoChangesProposedError';
  }
}
