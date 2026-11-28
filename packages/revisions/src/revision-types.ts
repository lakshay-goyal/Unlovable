/** HEAD moved since parentRevisionId was read */
export class RevisionConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RevisionConflictError';
  }
}
// Thrown by spec 03; defined here so every caller can import them from @repo/revisions.
/** the change modifies no file */
export class EmptyRevisionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmptyRevisionError';
  }
}
/** revision id not in this project */
export class RevisionNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RevisionNotFoundError';
  }
}
/** stored snapshot fails its sha256 check */
export class RevisionIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RevisionIntegrityError';
  }
}
/** absolute, '..' or empty path */
export class InvalidRevisionFilePathError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidRevisionFilePathError';
  }
}
