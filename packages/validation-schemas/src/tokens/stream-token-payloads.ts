import { z } from 'zod';

import type {
  CodeGenerationSandboxControlTokenPayload,
  CodeGenerationStreamTokenPayload,
  PlanStreamTokenPayload,
} from '@repo/shared-types';

/**
 * Shapes of the signed stream/control token payloads. A valid HMAC only proves the token was
 * minted with our secret; these schemas make sure the decoded payload still has every field the
 * verifiers return to callers before anything downstream trusts it.
 */
const requiredString = z.string().min(1);

export const planStreamTokenPayloadSchema = z.object({
  jobId: requiredString,
  planId: requiredString,
  userId: requiredString,
  expiresAt: requiredString,
  nonce: requiredString,
}) satisfies z.ZodType<PlanStreamTokenPayload>;

export const codeGenerationStreamTokenPayloadSchema = z.object({
  jobId: requiredString,
  codeGenerationId: requiredString,
  planId: requiredString,
  userId: requiredString,
  expiresAt: requiredString,
  nonce: requiredString,
}) satisfies z.ZodType<CodeGenerationStreamTokenPayload>;

// Legacy rows can carry an empty job id, and control tokens are bound to codeGenerationId, not jobId.
export const codeGenerationSandboxControlTokenPayloadSchema = z.object({
  jobId: z.string(),
  codeGenerationId: requiredString,
  planId: requiredString,
  userId: requiredString,
  expiresAt: requiredString,
  nonce: requiredString,
}) satisfies z.ZodType<CodeGenerationSandboxControlTokenPayload>;
