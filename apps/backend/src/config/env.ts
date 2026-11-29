import {
  DEFAULT_BACKEND_PORT,
  DEFAULT_REDIS_URL,
  DEFAULT_PLAN_ORCHESTRATOR_URL,
  DEFAULT_CODEGEN_ORCHESTRATOR_URL,
  DEFAULT_CODEGENERATION_CONTROL_URL,
  DEFAULT_CODEGENERATION_CONTROL_PUBLIC_URL,
  CODEGENERATION_SANDBOX_HEARTBEAT_INTERVAL_MS,
  DEFAULT_BACKEND_ALLOWED_ORIGINS,
  PREVIEW_HEARTBEAT_INTERVAL_MS,
  PREVIEW_PRESENCE_WINDOW_MS,
} from '@repo/config';
import { z } from 'zod';

/**
 * Validated backend environment. A bad value throws at boot naming the variable;
 * a blank value counts as unset and uses the default.
 */

const DEFAULT_MAX_ACTIVE_GENERATIONS_PER_USER = 2;

/** Blank values count as unset, so a copied-but-empty `.env` line uses the default. */
function blankAsUnset(value: unknown): unknown {
  return typeof value === 'string' && value.trim() === '' ? undefined : value;
}

function positiveInteger(defaultValue: number) {
  return z.preprocess(
    blankAsUnset,
    z.coerce
      .number({ invalid_type_error: 'expected a whole number of at least 1' })
      .int('expected a whole number of at least 1')
      .min(1, 'expected a whole number of at least 1')
      .default(defaultValue)
  );
}

function optionalUrl() {
  return z.preprocess(blankAsUnset, z.string().url().optional());
}

function urlWithDefault(defaultValue: string) {
  return z.preprocess(blankAsUnset, z.string().url().default(defaultValue));
}

/** Comma-separated list of absolute origin URLs. */
const originList = z.preprocess(
  blankAsUnset,
  z
    .string()
    .default(DEFAULT_BACKEND_ALLOWED_ORIGINS.join(','))
    .transform((value, context) => {
      const origins = value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean);
      const invalid = origins.filter((origin) => !z.string().url().safeParse(origin).success);
      if (invalid.length > 0) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: `invalid origin "${invalid.join(', ')}"; expected a URL such as http://localhost:3001`,
        });
        return z.NEVER;
      }
      return origins;
    })
);

const backendEnvironmentSchema = z.object({
  PORT: z.preprocess(
    blankAsUnset,
    z.coerce.number().int().min(1).max(65_535).default(Number(DEFAULT_BACKEND_PORT))
  ),
  REDIS_URL: urlWithDefault(DEFAULT_REDIS_URL),
  PLAN_ORCHESTRATOR_URL: urlWithDefault(DEFAULT_PLAN_ORCHESTRATOR_URL),
  PLAN_ORCHESTRATOR_WS_URL: optionalUrl(),
  CODEGEN_ORCHESTRATOR_URL: urlWithDefault(DEFAULT_CODEGEN_ORCHESTRATOR_URL),
  CODEGEN_ORCHESTRATOR_WS_URL: optionalUrl(),
  CODEGENERATION_CONTROL_URL: optionalUrl(),
  CODEGENERATION_CONTROL_PUBLIC_URL: optionalUrl(),
  CODEGENERATION_SANDBOX_HEARTBEAT_INTERVAL_MS: positiveInteger(
    CODEGENERATION_SANDBOX_HEARTBEAT_INTERVAL_MS
  ),
  BACKEND_ALLOWED_ORIGINS: originList,
  PREVIEW_HEARTBEAT_INTERVAL_MS: positiveInteger(PREVIEW_HEARTBEAT_INTERVAL_MS),
  PREVIEW_PRESENCE_WINDOW_MS: positiveInteger(PREVIEW_PRESENCE_WINDOW_MS),
  MAX_ACTIVE_GENERATIONS_PER_USER: positiveInteger(DEFAULT_MAX_ACTIVE_GENERATIONS_PER_USER),
});

/** Reads and validates the backend environment; throws naming every invalid variable. */
export function parseBackendEnv(environment: Record<string, string | undefined>) {
  const result = backendEnvironmentSchema.safeParse(environment);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => {
        const name = issue.path.join('.');
        return `${name}="${environment[name] ?? ''}": ${issue.message}`;
      })
      .join('; ');
    throw new Error(`Invalid backend environment. ${problems}`);
  }

  const values = result.data;
  return {
    port: values.PORT,
    redisUrl: values.REDIS_URL,
    planOrchestratorUrl: values.PLAN_ORCHESTRATOR_URL,
    planOrchestratorWsUrl: values.PLAN_ORCHESTRATOR_WS_URL,
    codegenOrchestratorUrl: values.CODEGEN_ORCHESTRATOR_URL,
    codegenOrchestratorWsUrl: values.CODEGEN_ORCHESTRATOR_WS_URL,
    codegenerationControlUrl:
      values.CODEGENERATION_CONTROL_URL ?? DEFAULT_CODEGENERATION_CONTROL_URL,
    codegenerationControlPublicUrl:
      values.CODEGENERATION_CONTROL_PUBLIC_URL ??
      values.CODEGENERATION_CONTROL_URL ??
      DEFAULT_CODEGENERATION_CONTROL_PUBLIC_URL,
    codegenerationSandboxHeartbeatIntervalMs: values.CODEGENERATION_SANDBOX_HEARTBEAT_INTERVAL_MS,
    allowedOrigins: values.BACKEND_ALLOWED_ORIGINS,
    previewHeartbeatIntervalMs: values.PREVIEW_HEARTBEAT_INTERVAL_MS,
    previewPresenceWindowMs: values.PREVIEW_PRESENCE_WINDOW_MS,
    maxActiveGenerationsPerUser: values.MAX_ACTIVE_GENERATIONS_PER_USER,
  };
}

export const env = parseBackendEnv(process.env);
