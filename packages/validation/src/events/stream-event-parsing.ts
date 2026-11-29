import { z } from 'zod';

/** An event read back from Redis (stream entry or pub/sub message) does not match its contract. */
export class InvalidStreamEventError extends Error {
  constructor(
    public readonly path: string,
    detail: string
  ) {
    super(`Stream event is invalid at "${path}": ${detail}`);
    this.name = 'InvalidStreamEventError';
  }
}

/** Every event on a stream or channel is a JSON object tagged with a non-empty `type`. */
export const streamEventBaseSchema = z.looseObject({ type: z.string().min(1) });

/** The ids the event stream writer adds to a live pub/sub message. */
export const publishedStreamEventMetaSchema = z.looseObject({
  streamId: z.string().min(1),
  streamKey: z.string().min(1),
});

/**
 * Validates `raw` against `schema` and returns `raw` itself, so keys the schema does not list
 * (fields added by a newer producer, or `streamId`/`streamKey` on a live message) are kept for
 * relays. Throws `InvalidStreamEventError` naming the first bad field.
 */
export function parseWithStreamEventSchema<TEvent>(schema: z.ZodType, raw: unknown): TEvent {
  const result = schema.safeParse(raw);

  if (!result.success) {
    const issue = result.error.issues[0];
    const issuePath = issue?.path.map(String).join('.') ?? '';
    // A discriminated union reports an unknown or missing "type" at the root.
    const isTypeProblem =
      issuePath === '' &&
      issue?.code === 'invalid_union' &&
      typeof raw === 'object' &&
      raw !== null;
    const path = issuePath || (isTypeProblem ? 'type' : '(event)');
    throw new InvalidStreamEventError(path, issue?.message ?? 'invalid value');
  }

  return raw as TEvent;
}

/** Any `{ type: string }` object: for readers that only relay events they do not interpret. */
export function parseStreamEventBase(raw: unknown): { type: string } {
  return parseWithStreamEventSchema<{ type: string }>(streamEventBaseSchema, raw);
}

/** The `streamId`/`streamKey` pair on a live pub/sub message. */
export function parsePublishedStreamEventMeta(raw: unknown): {
  streamId: string;
  streamKey: string;
} {
  return parseWithStreamEventSchema<{ streamId: string; streamKey: string }>(
    publishedStreamEventMetaSchema,
    raw
  );
}
