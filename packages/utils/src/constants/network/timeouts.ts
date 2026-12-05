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

// Preview presence and durable job defaults (feature 001-architecture-revamp).
export const PREVIEW_HEARTBEAT_INTERVAL_MS = 30_000;
export const PREVIEW_PRESENCE_WINDOW_MS = 90_000;
export const PREVIEW_SANDBOX_IDLE_TIMEOUT_MS = 300_000;
export const PREVIEW_PAUSED_KILL_AFTER_MS = 86_400_000;
export const PREVIEW_ENSURE_DEDUPLICATE_SECONDS = 60;
export const JOB_DEFAULT_MAX_ATTEMPTS = 3;
export const JOB_RETRY_DELAYS_MS = [2_000, 10_000, 30_000] as const;
export const JOB_DEDUPLICATE_SECONDS = 86_400;
export const EVENT_STREAM_EXPIRE_AFTER_FINISH_SECONDS = 86_400;

// Outbound HTTP timeouts for calls that had none.
/** One OpenRouter `/embeddings` batch (plan retrieval and component indexing). */
export const EMBEDDINGS_REQUEST_TIMEOUT_MS = 30_000;
/** S3 clients: time to open a connection, then the longest a socket may sit idle mid-request. */
export const S3_CONNECTION_TIMEOUT_MS = 5_000;
export const S3_REQUEST_TIMEOUT_MS = 30_000;
/** Web and mobile calls through `BackendApiClient`; every backend route answers quickly (work is queued). */
export const BACKEND_API_REQUEST_TIMEOUT_MS = 30_000;
/** Server-side page loads in apps/web: a hung backend fails the render instead of holding it open. */
export const WEB_SERVER_BACKEND_FETCH_TIMEOUT_MS = 10_000;
