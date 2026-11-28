/** Throw this from a job handler when retrying cannot help (bad input, unknown kind). */
import type { Clock } from '@repo/types/pipeline-runtime/job-queue-types';

export class PermanentJobFailure extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermanentJobFailure';
  }
}
export const systemClock: Clock = { now: () => new Date() };
