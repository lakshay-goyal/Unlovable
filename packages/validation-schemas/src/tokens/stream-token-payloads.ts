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

/*
 * `typ` names the token kind, so a token of one kind (e.g. a 24 h sandbox control token) never
 * verifies as another (a codegen stream token): they share the signing secret and their fields.
 * A token with another kind fails these schemas. A token without `typ` was minted before the
 * claim existed and is accepted until it expires (at most 24 h after the deploy); every token
 * minted now carries it, so the `.optional()` can be dropped once that window has passed.
 */

export const planStreamTokenPayloadSchema = z.object({
  jobId: requiredString,
  planId: requiredString,
  userId: requiredString,
  expiresAt: requiredString,
  nonce: requiredString,
  typ: z.literal('plan_stream').optional(),
}) satisfies z.ZodType<PlanStreamTokenPayload>;

export const codeGenerationStreamTokenPayloadSchema = z.object({
  jobId: requiredString,
  codeGenerationId: requiredString,
  planId: requiredString,
  userId: requiredString,
  expiresAt: requiredString,
  nonce: requiredString,
  typ: z.literal('codegen_stream').optional(),
}) satisfies z.ZodType<CodeGenerationStreamTokenPayload>;

// Legacy rows can carry an empty job id, and control tokens are bound to codeGenerationId, not jobId.
export const codeGenerationSandboxControlTokenPayloadSchema = z.object({
  jobId: z.string(),
  codeGenerationId: requiredString,
  planId: requiredString,
  userId: requiredString,
  expiresAt: requiredString,
  nonce: requiredString,
  typ: z.literal('sandbox_control').optional(),
}) satisfies z.ZodType<CodeGenerationSandboxControlTokenPayload>;
