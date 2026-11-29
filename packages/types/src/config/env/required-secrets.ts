export type RequiredSecretsServiceName =
  | 'backend'
  | 'codegeneration'
  | 'plangeneration'
  | 'codegen-orchestrator'
  | 'plan-orchestrator';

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

export class UnknownServiceNameError extends Error {
  constructor(public readonly serviceName: string) {
    super(
      `assertRequiredSecretsArePresent was called with an unknown service name "${serviceName}". Known names: ${Object.keys(REQUIRED_SECRETS_BY_SERVICE).join(', ')}.`
    );
    this.name = 'UnknownServiceNameError';
  }
}

export const REQUIRED_SECRETS_BY_SERVICE: Record<RequiredSecretsServiceName, readonly string[]> = {
  backend: ['BETTER_AUTH_SECRET', 'PLAN_STREAM_TOKEN_SECRET', 'CODEGEN_STREAM_TOKEN_SECRET'],
  codegeneration: [
    'CODEGEN_STREAM_TOKEN_SECRET',
    'E2B_API_KEY',
    'OPENROUTER_API_KEY',
    'DATABASE_URL',
  ],
  plangeneration: ['OPENROUTER_API_KEY', 'DATABASE_URL'],
  'codegen-orchestrator': ['CODEGEN_STREAM_TOKEN_SECRET'],
  'plan-orchestrator': ['PLAN_STREAM_TOKEN_SECRET'],
};
