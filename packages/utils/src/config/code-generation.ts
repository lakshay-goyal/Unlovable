import { serviceConfiguration } from '@repo/utils/config/code-generation-service';
import { parseCodegenConfig } from '@repo/utils/env/services/codegen-worker';

export { parseCodegenConfig } from '@repo/utils/env/services/codegen-worker';
export { OPENROUTER_CHAT_COMPLETIONS_URL as openRouterUrl } from '@repo/utils/constants/services/code-generation-worker';

const codegenConfig = parseCodegenConfig(process.env);

export const redisUrl = codegenConfig.redisUrl;

export const sandboxRequestTimeoutMs = codegenConfig.sandboxRequestTimeoutMs;
export const sandboxInstallTimeoutMs = codegenConfig.sandboxInstallTimeoutMs;
export const sandboxBuildTimeoutMs = codegenConfig.sandboxBuildTimeoutMs;
export const sandboxStartTimeoutMs = codegenConfig.sandboxStartTimeoutMs;
export const sandboxInitialTimeoutMs = codegenConfig.sandboxInitialTimeoutMs;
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

/** E2B template overrides; unset means the alias from `@repo/utils/constants/codegen`. */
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
