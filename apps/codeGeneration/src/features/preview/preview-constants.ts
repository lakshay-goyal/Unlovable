/**
 * Fixed numbers and messages of the Preview Manager (spec 08). Tunable values (lock TTL,
 * timeouts, repair limit) live in `config/service-config.ts`; these never change per deploy.
 */

/** How often a running preview job extends its sandbox timeout, job lease and project lock. */
export const PREVIEW_JOB_KEEPALIVE_INTERVAL_MS = 30_000;
/** Dev-server stderr kept for the error text of a failed preview (and the repair prompt). */
export const PREVIEW_STDERR_TAIL_MAX_CHARACTERS = 6_000;
/** A crashing app can log on every request; publish at most this many stderr lines per restart. */
export const PREVIEW_STDERR_STAGE_LOG_LIMIT = 50;
export const PREVIEW_UNSUPPORTED_STACK_MESSAGE =
  'Preview is only available for React and Next.js projects.';
export const PREVIEW_DEV_SERVER_KILL_COMMAND =
  'pkill -f vite || true; pkill -f "next dev" || true; pkill -f next-server || true';
