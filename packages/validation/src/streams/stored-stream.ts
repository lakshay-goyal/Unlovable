import { z } from 'zod';

export const storedStreamSchema = z.object({
  url: z.string().optional(),
  token: z.string().optional(),
  expiresAt: z.string().optional(),
});
