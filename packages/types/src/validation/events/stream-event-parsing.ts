export class InvalidStreamEventError extends Error {
  constructor(
    public readonly path: string,
    detail: string
  ) {
    super(`Stream event is invalid at "${path}": ${detail}`);
    this.name = 'InvalidStreamEventError';
  }
}
