import { z } from 'zod';

const defaultAllowedOrigins = 'http://localhost:3001,http://127.0.0.1:3001';

/** Blank values count as unset, so a copied-but-empty `.env` line uses the default. */
function blankAsUnset(value: unknown): unknown {
  return typeof value === 'string' && value.trim() === '' ? undefined : value;
}

function positiveInteger(defaultValue: number) {
  return z.preprocess(blankAsUnset, z.coerce.number().int().min(1).default(defaultValue));
}

function nonNegativeInteger(defaultValue: number) {
  return z.preprocess(blankAsUnset, z.coerce.number().int().min(0).default(defaultValue));
}

function optionalText() {
  return z.preprocess(blankAsUnset, z.string().optional());
}

/** Comma-separated origins; each must be `*` or an absolute URL. */
const originList = z.preprocess(
  blankAsUnset,
  z
    .string()
    .optional()
    .transform((value, context) => {
      if (value === undefined) return undefined;
      const origins = value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean);
      const invalid = origins.filter(
        (origin) => origin !== '*' && !z.string().url().safeParse(origin).success
      );
      if (invalid.length > 0) {
        context.addIssue({
          code: 'custom',
          message: `invalid origin "${invalid.join(', ')}"; expected * or a URL such as http://localhost:3001`,
        });
        return z.NEVER;
      }
      return origins;
    })
);

const codegenEnvironmentSchema = z.object({
  NODE_ENV: optionalText(),
  REDIS_URL: z.preprocess(blankAsUnset, z.string().url().default('redis://localhost:6379')),
  REDIS_RETRY_MS: positiveInteger(2_000),
  E2B_REQUEST_TIMEOUT_MS: positiveInteger(120_000),
  E2B_COMMAND_TIMEOUT_MS: positiveInteger(120_000),
  E2B_INSTALL_TIMEOUT_MS: positiveInteger(180_000),
  E2B_BUILD_TIMEOUT_MS: positiveInteger(240_000),
  E2B_START_TIMEOUT_MS: positiveInteger(180_000),
  E2B_SANDBOX_INITIAL_TIMEOUT_MS: positiveInteger(900_000),
  E2B_SANDBOX_HEARTBEAT_TIMEOUT_MS: positiveInteger(180_000),
  E2B_SANDBOX_HEARTBEAT_INTERVAL_MS: positiveInteger(30_000),
  CODEGEN_BUILD_REPAIR_ATTEMPTS: nonNegativeInteger(2),
  CODEGEN_BUILD_REPAIR_ERROR_CHARS: positiveInteger(6_000),
  CODEGEN_BUILD_REPAIR_FILES_CHARS: positiveInteger(60_000),
  CODEGEN_START_STDERR_PUBLISH_CAP: nonNegativeInteger(50),
  E2B_INCREMENTAL_SYNC_INTERVAL_MS: positiveInteger(2_000),
  CODEGENERATION_CONTROL_PORT: z.preprocess(
    blankAsUnset,
    z.coerce.number().int().min(1).max(65_535).default(3005)
  ),
  CODEGENERATION_ALLOWED_ORIGINS: originList,
  BACKEND_ALLOWED_ORIGINS: originList,
  E2B_VITE_TEMPLATE: optionalText(),
  E2B_NEXT_TEMPLATE: optionalText(),
});

/** Reads and validates the codegen worker environment; throws naming every invalid variable. */
export function parseCodegenConfig(environment: Record<string, string | undefined>) {
  const result = codegenEnvironmentSchema.safeParse(environment);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid codeGeneration codegen configuration. ${problems}`);
  }
  const values = result.data;
  return {
    nodeEnvironment: values.NODE_ENV,
    redisUrl: values.REDIS_URL,
    redisRetryMs: values.REDIS_RETRY_MS,
    sandboxRequestTimeoutMs: values.E2B_REQUEST_TIMEOUT_MS,
    sandboxCommandTimeoutMs: values.E2B_COMMAND_TIMEOUT_MS,
    sandboxInstallTimeoutMs: values.E2B_INSTALL_TIMEOUT_MS,
    sandboxBuildTimeoutMs: values.E2B_BUILD_TIMEOUT_MS,
    sandboxStartTimeoutMs: values.E2B_START_TIMEOUT_MS,
    sandboxInitialTimeoutMs: values.E2B_SANDBOX_INITIAL_TIMEOUT_MS,
    sandboxHeartbeatTimeoutMs: values.E2B_SANDBOX_HEARTBEAT_TIMEOUT_MS,
    sandboxKeepAliveIntervalMs: values.E2B_SANDBOX_HEARTBEAT_INTERVAL_MS,
    sandboxBuildRepairAttempts: values.CODEGEN_BUILD_REPAIR_ATTEMPTS,
    buildRepairErrorChars: values.CODEGEN_BUILD_REPAIR_ERROR_CHARS,
    buildRepairFilesChars: values.CODEGEN_BUILD_REPAIR_FILES_CHARS,
    startStderrPublishCap: values.CODEGEN_START_STDERR_PUBLISH_CAP,
    sandboxIncrementalSyncIntervalMs: values.E2B_INCREMENTAL_SYNC_INTERVAL_MS,
    sandboxControlPort: values.CODEGENERATION_CONTROL_PORT,
    sandboxControlAllowedOrigins:
      values.CODEGENERATION_ALLOWED_ORIGINS ??
      values.BACKEND_ALLOWED_ORIGINS ??
      defaultAllowedOrigins.split(','),
    e2bViteTemplate: values.E2B_VITE_TEMPLATE,
    e2bNextTemplate: values.E2B_NEXT_TEMPLATE,
  };
}
