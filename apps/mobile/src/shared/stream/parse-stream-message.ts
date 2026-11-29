import { parseCodeGenerationStreamEvent } from '@repo/validation/events/codegen-stream-events';
import { parsePlanStreamEvent } from '@repo/validation/events/plan-stream-events';
import { z } from 'zod';

import type { CodeGenerationStreamEvent, PlanStreamEvent, StreamMetadata } from '@repo/types';

/**
 * Parses one WebSocket message body with an event contract parser. Returns null when the body
 * is not a string, not JSON, or does not match the contract, so a bad message is skipped
 * instead of crashing the screen.
 */
function parseStreamMessage<TEvent>(data: unknown, parse: (raw: unknown) => TEvent): TEvent | null {
  if (typeof data !== 'string') {
    return null;
  }

  try {
    return parse(JSON.parse(data));
  } catch {
    return null;
  }
}

export function parsePlanStreamMessage(data: unknown): PlanStreamEvent | null {
  return parseStreamMessage(data, parsePlanStreamEvent);
}

export function parseCodeGenerationStreamMessage(data: unknown): CodeGenerationStreamEvent | null {
  return parseStreamMessage(data, parseCodeGenerationStreamEvent);
}

const streamMetadataSchema = z.object({
  url: z.string().min(1),
  token: z.string(),
  expiresAt: z.string(),
});

/** Reads stream metadata saved in secure storage; null when not JSON or the wrong shape. */
export function parseStoredStreamMetadata(value: string): StreamMetadata | null {
  let raw: unknown;

  try {
    raw = JSON.parse(value);
  } catch {
    return null;
  }

  const result = streamMetadataSchema.safeParse(raw);

  return result.success ? result.data : null;
}
