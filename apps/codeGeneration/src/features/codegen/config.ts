/**
 * Centralised env-driven configuration for the code generation worker.
 *
 * Every tunable (Redis endpoint, E2B timeouts, OpenRouter model, repair budgets)
 * is resolved once here so the rest of the feature reads named constants instead
 * of scattered `process.env` lookups. Starter-file path constants live next to
 * their consumer in `starter-files.ts` because they depend on `import.meta.url`.
 */

export const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
export const redisRetryMs = Number(process.env.REDIS_RETRY_MS ?? 2_000);

export const defaultCodegenModel = 'moonshotai/kimi-k2.5';
export const openRouterUrl = 'https://openrouter.ai/api/v1/chat/completions';

export const sandboxRequestTimeoutMs = Number(process.env.E2B_REQUEST_TIMEOUT_MS ?? 120_000);
export const sandboxCommandTimeoutMs = Number(process.env.E2B_COMMAND_TIMEOUT_MS ?? 120_000);
export const sandboxInstallTimeoutMs = Number(process.env.E2B_INSTALL_TIMEOUT_MS ?? 180_000);
export const sandboxBuildTimeoutMs = Number(process.env.E2B_BUILD_TIMEOUT_MS ?? 240_000);
export const sandboxStartTimeoutMs = Number(process.env.E2B_START_TIMEOUT_MS ?? 180_000);
export const sandboxInitialTimeoutMs = Number(
  process.env.E2B_SANDBOX_INITIAL_TIMEOUT_MS ?? 900_000
);
export const sandboxHeartbeatTimeoutMs = Number(
  process.env.E2B_SANDBOX_HEARTBEAT_TIMEOUT_MS ?? 180_000
);
// Server-side keepalive cadence used while building (no browser client attached
// to send heartbeats). Must be well under the sandbox timeout.
export const sandboxKeepAliveIntervalMs = Number(
  process.env.E2B_SANDBOX_HEARTBEAT_INTERVAL_MS ?? 30_000
);
// Max codegen repair passes for a failing production build (compile/type/import
// errors only — OOM/SIGKILL/sandbox-loss are not code-fixable and are skipped).
export const sandboxBuildRepairAttempts = Number(process.env.CODEGEN_BUILD_REPAIR_ATTEMPTS ?? 2);
// Char budget for the build error + files bundled into a repair re-prompt.
export const buildRepairErrorChars = Number(process.env.CODEGEN_BUILD_REPAIR_ERROR_CHARS ?? 6_000);
export const buildRepairFilesChars = Number(process.env.CODEGEN_BUILD_REPAIR_FILES_CHARS ?? 60_000);
// Max dev-server stderr lines republished per (re)start. A panicking app logs on
// every request; without a cap the SSE/Redis fan-out floods and rotates logs.
export const startStderrPublishCap = Number(process.env.CODEGEN_START_STDERR_PUBLISH_CAP ?? 50);

// Throttle window for incremental sandbox file syncs during the LLM stream.
export const sandboxIncrementalSyncIntervalMs = Number(
  process.env.E2B_INCREMENTAL_SYNC_INTERVAL_MS ?? 2_000
);

export const sandboxControlPort = Number(process.env.CODEGENERATION_CONTROL_PORT ?? 3005);
export const sandboxControlAllowedOrigins = (
  process.env.CODEGENERATION_ALLOWED_ORIGINS ??
  process.env.BACKEND_ALLOWED_ORIGINS ??
  'http://localhost:3001,http://127.0.0.1:3001'
)
  .split(',')
  .map((origin: string) => origin.trim())
  .filter(Boolean);
