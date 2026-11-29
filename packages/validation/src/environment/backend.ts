import { z } from 'zod/v3';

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
function originList(defaultAllowedOrigins: readonly string[]) {
  return z.preprocess(
    blankAsUnset,
    z
      .string()
      .default(defaultAllowedOrigins.join(','))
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
}

export function createBackendEnvironmentSchema(defaults: {
  DEFAULT_BACKEND_PORT: string | number;
  DEFAULT_REDIS_URL: string;
  DEFAULT_PLAN_ORCHESTRATOR_URL: string;
  DEFAULT_CODEGEN_ORCHESTRATOR_URL: string;
  CODEGENERATION_SANDBOX_HEARTBEAT_INTERVAL_MS: number;
  PREVIEW_HEARTBEAT_INTERVAL_MS: number;
  PREVIEW_PRESENCE_WINDOW_MS: number;
  DEFAULT_BACKEND_ALLOWED_ORIGINS: readonly string[];
}) {
  return z.object({
    PORT: z.preprocess(
      blankAsUnset,
      z.coerce.number().int().min(1).max(65_535).default(Number(defaults.DEFAULT_BACKEND_PORT))
    ),
    REDIS_URL: urlWithDefault(defaults.DEFAULT_REDIS_URL),
    PLAN_ORCHESTRATOR_URL: urlWithDefault(defaults.DEFAULT_PLAN_ORCHESTRATOR_URL),
    PLAN_ORCHESTRATOR_WS_URL: optionalUrl(),
    CODEGEN_ORCHESTRATOR_URL: urlWithDefault(defaults.DEFAULT_CODEGEN_ORCHESTRATOR_URL),
    CODEGEN_ORCHESTRATOR_WS_URL: optionalUrl(),
    CODEGENERATION_CONTROL_URL: optionalUrl(),
    CODEGENERATION_CONTROL_PUBLIC_URL: optionalUrl(),
    CODEGENERATION_SANDBOX_HEARTBEAT_INTERVAL_MS: positiveInteger(
      defaults.CODEGENERATION_SANDBOX_HEARTBEAT_INTERVAL_MS
    ),
    BACKEND_ALLOWED_ORIGINS: originList(defaults.DEFAULT_BACKEND_ALLOWED_ORIGINS),
    PREVIEW_HEARTBEAT_INTERVAL_MS: positiveInteger(defaults.PREVIEW_HEARTBEAT_INTERVAL_MS),
    PREVIEW_PRESENCE_WINDOW_MS: positiveInteger(defaults.PREVIEW_PRESENCE_WINDOW_MS),
    MAX_ACTIVE_GENERATIONS_PER_USER: positiveInteger(DEFAULT_MAX_ACTIVE_GENERATIONS_PER_USER),
  });
}
