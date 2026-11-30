export type RequiredSecretsServiceName =
  | 'backend'
  | 'codegeneration'
  | 'plangeneration'
  | 'codegen-orchestrator'
  | 'plan-orchestrator';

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
