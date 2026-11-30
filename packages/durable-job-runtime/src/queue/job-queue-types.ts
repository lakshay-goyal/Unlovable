import type { Clock } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

export { PermanentJobFailure } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';
/** Throw this from a job handler when retrying cannot help (bad input, unknown kind). */

export const systemClock: Clock = { now: () => new Date() };
