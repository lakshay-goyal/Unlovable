export class BlobNotFoundError extends Error {
  constructor(key: string) {
    super(`No stored object was found at "${key}".`);
    this.name = 'BlobNotFoundError';
  }
}
