import { z } from 'zod';

/** Response body of the OpenAI-compatible `/embeddings` endpoint. */
export const embeddingResponseSchema = z.object({
  data: z.array(
    z.object({
      index: z.number(),
      embedding: z.array(z.number()).min(1),
    })
  ),
});
