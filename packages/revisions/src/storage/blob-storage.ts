/**
 * The two-method contract every place that stores revision files must follow.
 * The revision store only talks to this interface, so S3, local disk and the
 * in-memory test double are interchangeable.
 */

export interface BlobStorage {
  /** Writes the object once. A second write of the same key keeps the first bytes. */
  putObjectIfAbsent(input: {
    key: string;
    body: Uint8Array;
    contentType: string;
  }): Promise<'created' | 'already_exists'>;
  /** Reads the object, or throws `BlobNotFoundError` when the key does not exist. */
  getObject(key: string): Promise<Uint8Array>;
}

export class BlobNotFoundError extends Error {
  constructor(key: string) {
    super(`No stored object was found at "${key}".`);
    this.name = 'BlobNotFoundError';
  }
}
