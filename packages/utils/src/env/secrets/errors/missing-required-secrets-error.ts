export class MissingRequiredSecretsError extends Error {
  constructor(
    public readonly serviceName: string,
    public readonly problemVariableNames: string[]
  ) {
    super(
      `The ${serviceName} service cannot start in production. Set these environment variables to strong, private values: ${problemVariableNames.join(', ')}.`
    );
    this.name = 'MissingRequiredSecretsError';
  }
}
