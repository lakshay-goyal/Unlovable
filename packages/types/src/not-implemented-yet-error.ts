export class NotImplementedYetError extends Error {
  constructor(
    public readonly functionName: string,
    public readonly ownerSpec: string
  ) {
    super(
      `${functionName} is not implemented yet. It is built by ${ownerSpec} of feature 001-architecture-revamp.`
    );
    this.name = 'NotImplementedYetError';
  }
}
