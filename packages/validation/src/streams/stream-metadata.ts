import { z } from 'zod';

export const streamMetadataSchema = z.object({
  url: z.string().min(1),
  token: z.string(),
  expiresAt: z.string(),
});
