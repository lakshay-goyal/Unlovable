/**
 * Centralised env-driven configuration for the code generation worker.
 *
 * Every tunable (Redis endpoint, E2B timeouts, OpenRouter model, repair budgets)
 * is resolved once here so the rest of the feature reads named constants instead
 * of scattered `process.env` lookups. Values are zod-validated at import, so a bad
 * value fails at boot naming the variable. OpenRouter settings come from the
 * service-wide `serviceConfiguration` so each variable is read in one place.
 * Starter-file path constants live next to their consumer in `starter-files.ts`
 * because they depend on `import.meta.url`.
 */

import { z } from 'zod';

import { serviceConfiguration } from '../../config/service-config';

export const defaultCodegenModel = 'moonshotai/kimi-k2.5';
export const openRouterUrl = 'https://openrouter.ai/api/v1/chat/completions';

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

const codegenConfig = parseCodegenConfig(process.env);

export const redisUrl = codegenConfig.redisUrl;
export const redisRetryMs = codegenConfig.redisRetryMs;

export const sandboxRequestTimeoutMs = codegenConfig.sandboxRequestTimeoutMs;
export const sandboxCommandTimeoutMs = codegenConfig.sandboxCommandTimeoutMs;
export const sandboxInstallTimeoutMs = codegenConfig.sandboxInstallTimeoutMs;
export const sandboxBuildTimeoutMs = codegenConfig.sandboxBuildTimeoutMs;
export const sandboxStartTimeoutMs = codegenConfig.sandboxStartTimeoutMs;
export const sandboxInitialTimeoutMs = codegenConfig.sandboxInitialTimeoutMs;
export const sandboxHeartbeatTimeoutMs = codegenConfig.sandboxHeartbeatTimeoutMs;
// Server-side keepalive cadence used while building (no browser client attached
// to send heartbeats). Must be well under the sandbox timeout.
export const sandboxKeepAliveIntervalMs = codegenConfig.sandboxKeepAliveIntervalMs;
// Max codegen repair passes for a failing production build (compile/type/import
// errors only — OOM/SIGKILL/sandbox-loss are not code-fixable and are skipped).
export const sandboxBuildRepairAttempts = codegenConfig.sandboxBuildRepairAttempts;
// Char budget for the build error + files bundled into a repair re-prompt.
export const buildRepairErrorChars = codegenConfig.buildRepairErrorChars;
export const buildRepairFilesChars = codegenConfig.buildRepairFilesChars;
// Max dev-server stderr lines republished per (re)start. A panicking app logs on
// every request; without a cap the SSE/Redis fan-out floods and rotates logs.
export const startStderrPublishCap = codegenConfig.startStderrPublishCap;

// Throttle window for incremental sandbox file syncs during the LLM stream.
export const sandboxIncrementalSyncIntervalMs = codegenConfig.sandboxIncrementalSyncIntervalMs;

export const sandboxControlPort = codegenConfig.sandboxControlPort;
export const sandboxControlAllowedOrigins = codegenConfig.sandboxControlAllowedOrigins;

/** E2B template overrides; unset means the alias from `@repo/config/codegen-templates`. */
export const e2bViteTemplate = codegenConfig.e2bViteTemplate;
export const e2bNextTemplate = codegenConfig.e2bNextTemplate;

/** OpenRouter settings for the legacy codegen stream and the sandbox repair re-prompt. */
/**
 * The OpenRouter key, read when a request is made (not at import) so a secret
 * rotated into the environment after boot is picked up, as before this config existed.
 * `getOpenRouterHeaders` throws when it is unset.
 */
export function readOpenRouterApiKey(
  environment: Record<string, string | undefined> = process.env
): string | null {
  const value = environment.OPENROUTER_API_KEY?.trim();
  return value ? value : null;
}
export const openRouterSiteUrl = serviceConfiguration.openRouterSiteUrl;
export const openRouterSiteName = serviceConfiguration.openRouterSiteName;
export const codegenModel = serviceConfiguration.codegenModel;
export const codegenTemperature = serviceConfiguration.codegenTemperature;
