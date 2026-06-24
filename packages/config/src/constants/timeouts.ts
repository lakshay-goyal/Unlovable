/**
 * Timeout and TTL constants (in milliseconds)
 */

// Token TTL values
export const PLAN_STREAM_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const CODEGEN_STREAM_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes
export const CODEGEN_SANDBOX_CONTROL_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

// Redis timeouts
export const REDIS_CONNECTION_TIMEOUT_MS = 2_000;
export const REDIS_OPERATION_TIMEOUT_MS = 5_000;
// Client-side cap on a single blocking BLPOP. Bun's RedisClient silently
// reconnects a dropped socket but orphans the in-flight blocking command (it
// never settles), which deadlocks a worker's pop loop forever. Capping the wait
// lets the loop re-issue a fresh BLPOP on the reconnected socket and self-heal.
export const REDIS_BLOCKING_POP_GUARD_MS = 20_000;

// Heartbeat intervals
export const CODEGENERATION_SANDBOX_HEARTBEAT_INTERVAL_MS = 60_000;
