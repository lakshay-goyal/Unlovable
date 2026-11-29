import { parseCodegenConfig } from '@repo/validation-schemas/environment/codegen-worker';

import { serviceConfiguration } from '../../config/service-config';

export { parseCodegenConfig } from '@repo/validation-schemas/environment/codegen-worker';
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

export const defaultCodegenModel = 'moonshotai/kimi-k2.5';
export const openRouterUrl = 'https://openrouter.ai/api/v1/chat/completions';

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

/** E2B template overrides; unset means the alias from `@repo/service-integrations/codegen-templates`. */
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
