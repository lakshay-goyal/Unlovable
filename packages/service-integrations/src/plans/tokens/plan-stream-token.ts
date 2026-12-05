import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

import { PLAN_STREAM_TOKEN_TTL_MS } from '@repo/utils/constants';
import { getPlanStreamTokenSecret } from '@repo/utils/env/secrets/stream-token-secrets';

import { planStreamTokenPayloadSchema } from '../stream-token-payloads';

import { base64UrlEncode, base64UrlDecode } from './encoding';

import type { PlanStreamTokenPayload } from '@repo/shared-types';

function signPayload(encodedPayload: string, secret?: string) {
  return base64UrlEncode(
    createHmac('sha256', getPlanStreamTokenSecret(secret)).update(encodedPayload).digest()
  );
}

export function createPlanStreamToken(
  input: Pick<PlanStreamTokenPayload, 'jobId' | 'planId' | 'userId'>,
  options: { now?: Date; ttlMs?: number; secret?: string } = {}
) {
  const now = options.now ?? new Date();
  const expiresAt = new Date(
    now.getTime() + (options.ttlMs ?? PLAN_STREAM_TOKEN_TTL_MS)
  ).toISOString();
  const payload: PlanStreamTokenPayload = {
    ...input,
    expiresAt,
    nonce: randomBytes(12).toString('hex'),
    typ: 'plan_stream',
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = signPayload(encodedPayload, options.secret);

  return {
    token: `${encodedPayload}.${signature}`,
    expiresAt,
  };
}

export function verifyPlanStreamToken(
  token: string,
  expected: Pick<PlanStreamTokenPayload, 'jobId'>,
  options: { now?: Date; secret?: string } = {}
): PlanStreamTokenPayload | null {
  const [encodedPayload, signature] = token.split('.');

  if (!encodedPayload || !signature) {
    return null;
  }

  const expectedSignature = signPayload(encodedPayload, options.secret);
  const signatureBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expectedSignature);

  if (
    signatureBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(signatureBuffer, expectedBuffer)
  ) {
    return null;
  }

  try {
    const parsed = planStreamTokenPayloadSchema.safeParse(
      JSON.parse(base64UrlDecode(encodedPayload))
    );

    if (!parsed.success) {
      return null;
    }

    const payload = parsed.data;

    if (payload.jobId !== expected.jobId) {
      return null;
    }

    const now = options.now ?? new Date();

    if (Number.isNaN(Date.parse(payload.expiresAt))) {
      return null;
    }

    if (new Date(payload.expiresAt).getTime() <= now.getTime()) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}
