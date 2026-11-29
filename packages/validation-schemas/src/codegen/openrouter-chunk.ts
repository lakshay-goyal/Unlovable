import { z } from 'zod';

/**
 * One `data:` payload of an OpenRouter (OpenAI-compatible) streaming response.
 * Only the object itself is required: every field the worker reads falls back
 * (`.catch`) when the provider sends an unexpected shape, and unknown provider
 * fields pass through, so a single odd chunk never aborts a stream.
 */
const optionalNumber = z.number().optional().catch(undefined);

export const openRouterStreamUsageSchema = z.looseObject({
  prompt_tokens: optionalNumber,
  completion_tokens: optionalNumber,
  cost: optionalNumber,
});

export const openRouterStreamChoiceSchema = z.looseObject({
  delta: z
    .looseObject({ content: z.string().optional().catch(undefined) })
    .optional()
    .catch(undefined),
  finish_reason: z.string().nullish().catch(null),
});

export const openRouterStreamChunkSchema = z.looseObject({
  // A present-but-odd error (e.g. a bare string) is still an error.
  error: z
    .looseObject({ message: z.string().optional().catch(undefined) })
    .nullish()
    .catch((ctx) => (ctx.value ? { message: undefined } : null)),
  choices: z.array(openRouterStreamChoiceSchema).optional().catch(undefined),
  usage: openRouterStreamUsageSchema.nullish().catch(null),
});

export type OpenRouterStreamChunk = z.infer<typeof openRouterStreamChunkSchema>;

/** Body of a non-streaming OpenRouter chat completion (`stream: false`). */
export const openRouterCompletionResponseSchema = z.looseObject({
  choices: z
    .array(
      z.looseObject({
        message: z.looseObject({ content: z.string().nullish() }).optional(),
        finish_reason: z.string().nullish(),
      })
    )
    .optional(),
});
