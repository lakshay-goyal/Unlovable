/**
 * Fails fast at boot when a production secret is missing, too short or a public default.
 * Spec 14 of feature 001-architecture-revamp.
 */
import { DEFAULT_CODEGEN_STREAM_SECRET, DEFAULT_STREAM_TOKEN_SECRET } from '../constants/auth';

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

export const TOKEN_SECRET_NAMES = [
  'BETTER_AUTH_SECRET',
  'PLAN_STREAM_TOKEN_SECRET',
  'CODEGEN_STREAM_TOKEN_SECRET',
] as const;

export const MINIMUM_TOKEN_SECRET_LENGTH = 32;

// Spellings without the dash are accepted for the orchestrators (spec 14 Q1).
const SERVICE_NAME_ALIASES: Record<string, RequiredSecretsServiceName> = {
  codegenorchestrator: 'codegen-orchestrator',
  planorchestrator: 'plan-orchestrator',
};

// Only variable NAMES ever go into this error. Never put a secret value here, not even part of one.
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

/** True when the value is one of the development secrets committed to this repo. */
export function isPublicDevelopmentDefault(value: string): boolean {
  return value === DEFAULT_STREAM_TOKEN_SECRET || value === DEFAULT_CODEGEN_STREAM_SECRET;
}

function isTooShortForATokenSecret(value: string): boolean {
  return value.length < MINIMUM_TOKEN_SECRET_LENGTH;
}

function isTokenSecretName(name: string): boolean {
  return (TOKEN_SECRET_NAMES as readonly string[]).includes(name);
}

function normalizeServiceName(serviceName: string): RequiredSecretsServiceName | null {
  const normalized = serviceName.trim().toLowerCase();
  // Object.hasOwn, not `in`: names inherited from Object.prototype ('constructor', '__proto__') are not services.
  if (Object.hasOwn(REQUIRED_SECRETS_BY_SERVICE, normalized)) {
    return normalized as RequiredSecretsServiceName;
  }
  return Object.hasOwn(SERVICE_NAME_ALIASES, normalized)
    ? (SERVICE_NAME_ALIASES[normalized] ?? null)
    : null;
}

/** Pure helper, used by the assertion and by tests. Returns names only, in table order. */
export function findProblemSecretNames(input: {
  serviceName: RequiredSecretsServiceName;
  environment: Record<string, string | undefined>;
}): string[] {
  const problemNames: string[] = [];
  for (const name of REQUIRED_SECRETS_BY_SERVICE[input.serviceName]) {
    const value = input.environment[name]?.trim() ?? '';
    if (value === '') {
      problemNames.push(name);
      continue;
    }
    if (
      isTokenSecretName(name) &&
      (isTooShortForATokenSecret(value) || isPublicDevelopmentDefault(value))
    ) {
      problemNames.push(name);
    }
  }
  return problemNames;
}

export function assertRequiredSecretsArePresent(
  serviceName: string,
  environment: Record<string, string | undefined> = process.env,
  warn: (message: string) => void = console.warn
): void {
  const knownServiceName = normalizeServiceName(serviceName);
  if (knownServiceName === null) {
    // A typo in an entrypoint is a programming mistake, so it throws in every environment.
    throw new UnknownServiceNameError(serviceName);
  }

  const problemNames = findProblemSecretNames({ serviceName: knownServiceName, environment });
  if (problemNames.length === 0) {
    return;
  }

  if (environment.NODE_ENV === 'production') {
    throw new MissingRequiredSecretsError(knownServiceName, problemNames);
  }

  // Development keeps booting with the public defaults; names only, never values.
  warn(`config.secrets.missing_in_development: ${problemNames.join(', ')}`);
}
