import { z } from 'zod';

import type { StoredStream } from '@repo/types/web/features/plan/components/plan-stream-details';

const storedStreamSchema = z.object({
  url: z.string().optional(),
  token: z.string().optional(),
  expiresAt: z.string().optional(),
});

/** Reads the stream metadata saved in sessionStorage; null when missing, not JSON, or the wrong shape. */
export function parseStoredStream(value: string | null): StoredStream | null {
  if (!value) {
    return null;
  }

  let raw: unknown;

  try {
    raw = JSON.parse(value);
  } catch {
    return null;
  }

  const result = storedStreamSchema.safeParse(raw);

  return result.success ? result.data : null;
}
