import { z } from 'zod';

import type { JobEnvelope } from '@repo/shared-types/durable-job-runtime/job-queue-types';

/**
 * The envelope `RedisStreamJobQueue` writes around every job. The payload is only required to be
 * present here; each consumer parses it with its own `parsePayload`.
 */
export const jobEnvelopeSchema = z.looseObject({
  jobId: z.string().min(1),
  attempt: z.number().int().positive(),
  enqueuedAt: z.string(),
  availableAt: z.string(),
  traceId: z.string(),
  payload: z.unknown().refine((payload) => payload !== undefined, 'payload is required'),
});

/** Returns the envelope (unchanged) when it matches the contract, else null. */
export function parseJobEnvelope(raw: unknown): JobEnvelope<unknown> | null {
  const result = jobEnvelopeSchema.safeParse(raw);
  return result.success ? (raw as JobEnvelope<unknown>) : null;
}
