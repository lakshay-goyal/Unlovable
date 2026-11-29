import { parseCodeGenerationStreamEvent } from '@repo/validation-schemas/events/codegen-stream-events';
import { parsePlanStreamEvent } from '@repo/validation-schemas/events/plan-stream-events';
import { parseProjectStreamEvent } from '@repo/validation-schemas/events/project-stream-events';

import type {
  CodeGenerationStreamEvent,
  PlanStreamEvent,
  ProjectStreamEvent,
} from '@repo/shared-types';

/**
 * Parses one WebSocket/SSE message body with an event contract parser. Returns null when the
 * body is not a string, not JSON, or does not match the contract, so a bad message is skipped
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

export function parseProjectStreamMessage(data: unknown): ProjectStreamEvent | null {
  return parseStreamMessage(data, parseProjectStreamEvent);
}
