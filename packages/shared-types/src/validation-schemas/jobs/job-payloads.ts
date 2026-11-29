export class InvalidJobPayloadError extends Error {
  constructor(
    public readonly path: string,
    detail: string
  ) {
    super(`Job payload is invalid at "${path}": ${detail}`);
    this.name = 'InvalidJobPayloadError';
  }
}
