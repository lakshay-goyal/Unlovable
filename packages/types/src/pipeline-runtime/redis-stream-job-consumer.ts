import type { JobEnvelope } from './job-queue-types';

export type JobOrError<TPayload> =
  | { job: JobEnvelope<TPayload>; errorMessage: null }
  | { job: null; errorMessage: string };
