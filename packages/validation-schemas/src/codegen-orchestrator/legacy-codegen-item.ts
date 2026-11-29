import { z } from 'zod';

/** The one field the legacy codegen drain reads from a legacy item; other legacy fields are ignored. */
export const legacyCodegenItemSchema = z
  .object({ codeGenerationId: z.string().min(1) })
  .passthrough();
