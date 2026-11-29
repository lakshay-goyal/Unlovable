import { DEFAULT_CODEGEN_STREAM_SECRET, DEFAULT_STREAM_TOKEN_SECRET } from '../constants/index';
import { isPublicDevelopmentDefault, MissingRequiredSecretsError } from '../env/required-secrets';

import type { Environment } from '@repo/shared-types/service-integrations/plans/stream-token-secrets';

/**
 * In production a blank value (docker compose passes an unset `${VAR}` as "") or a public
 * development default is not a configured secret, so it is skipped.
 */
function firstConfiguredProductionSecret(candidates: Array<string | undefined>): string | null {
  for (const candidate of candidates) {
    const value = candidate?.trim() ?? '';
    if (value !== '' && !isPublicDevelopmentDefault(value)) {
      return candidate as string;
    }
  }
  return null;
}

// Only the variable name goes into the error, never a value.
function throwIfProductionWouldUseDevelopmentDefault(
  environment: Environment,
  candidates: Array<string | undefined>,
  secretVariableName: string
): string | null {
  if (environment.NODE_ENV !== 'production') {
    return null;
  }
  const configured = firstConfiguredProductionSecret(candidates);
  if (configured === null) {
    throw new MissingRequiredSecretsError('stream-token', [secretVariableName]);
  }
  return configured;
}

/** Secret that signs plan stream tokens: override → PLAN_STREAM_TOKEN_SECRET → BETTER_AUTH_SECRET → dev default (development only). */
export function getPlanStreamTokenSecret(
  override?: string,
  environment: Environment = process.env
): string {
  const candidates = [
    override,
    environment.PLAN_STREAM_TOKEN_SECRET,
    environment.BETTER_AUTH_SECRET,
  ];
  const productionSecret = throwIfProductionWouldUseDevelopmentDefault(
    environment,
    candidates,
    'PLAN_STREAM_TOKEN_SECRET'
  );
  if (productionSecret !== null) {
    return productionSecret;
  }
  return (
    override ??
    environment.PLAN_STREAM_TOKEN_SECRET ??
    environment.BETTER_AUTH_SECRET ??
    DEFAULT_STREAM_TOKEN_SECRET
  );
}

/** Secret that signs codegen tokens: override → CODEGEN_ → PLAN_STREAM_TOKEN_SECRET → BETTER_AUTH_SECRET → dev default (development only). */
export function getCodegenStreamTokenSecret(
  override?: string,
  environment: Environment = process.env
): string {
  const candidates = [
    override,
    environment.CODEGEN_STREAM_TOKEN_SECRET,
    environment.PLAN_STREAM_TOKEN_SECRET,
    environment.BETTER_AUTH_SECRET,
  ];
  const productionSecret = throwIfProductionWouldUseDevelopmentDefault(
    environment,
    candidates,
    'CODEGEN_STREAM_TOKEN_SECRET'
  );
  if (productionSecret !== null) {
    return productionSecret;
  }
  return (
    override ??
    environment.CODEGEN_STREAM_TOKEN_SECRET ??
    environment.PLAN_STREAM_TOKEN_SECRET ??
    environment.BETTER_AUTH_SECRET ??
    DEFAULT_CODEGEN_STREAM_SECRET
  );
}
