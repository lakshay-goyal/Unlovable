/**
 * Fixed values for preview presence (spec 09): how many sessions one sweep reads,
 * the legacy heartbeat timeout for rows without a project, and the messages users see.
 */

/** Most sessions one keep-alive sweep reads from Postgres. */
export const PRESENCE_SWEEP_BATCH_SIZE = 500;

/** Timeout a legacy heartbeat gives a sandbox; same default as `features/codegen/config.ts`. */
export const LEGACY_SANDBOX_HEARTBEAT_TIMEOUT_MS = 180_000;

export const PRESENCE_PAUSED_MESSAGE = 'The preview was paused because nobody is viewing it.';
export const PRESENCE_STOPPED_MESSAGE = 'The preview sandbox stopped.';
