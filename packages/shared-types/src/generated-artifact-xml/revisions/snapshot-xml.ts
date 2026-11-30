export class SnapshotXmlFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotXmlFormatError';
  }
}
