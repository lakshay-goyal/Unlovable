import { z } from 'zod';

/**
 * Credentials of a sandbox control call (`/sandbox/heartbeat`, `/sandbox/stop`), gathered from the
 * Bearer header, the `codeGenerationId` query parameter or a JSON body before this check runs.
 */
export const sandboxControlRequestSchema = z.object({
  token: z.string().min(1),
  codeGenerationId: z.uuid(),
});

/** Optional JSON body fields; anything that is not a string is ignored rather than trusted. */
export const sandboxControlBodySchema = z.object({
  token: z.string().optional().catch(undefined),
  codeGenerationId: z.string().optional().catch(undefined),
});
