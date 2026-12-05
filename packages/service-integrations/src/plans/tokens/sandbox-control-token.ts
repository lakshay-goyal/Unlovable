import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

import { CODEGEN_SANDBOX_CONTROL_TOKEN_TTL_MS } from '@repo/utils/constants';
import { getCodegenStreamTokenSecret } from '@repo/utils/env/secrets/stream-token-secrets';

import { codeGenerationSandboxControlTokenPayloadSchema } from '../stream-token-payloads';

import { base64UrlEncode, base64UrlDecode } from './encoding';

import type { CodeGenerationSandboxControlTokenPayload } from '@repo/shared-types';

export function createCodeGenerationSandboxControlToken(
  input: Pick<
    CodeGenerationSandboxControlTokenPayload,
    'jobId' | 'codeGenerationId' | 'planId' | 'userId'
  >,
  options: { now?: Date; ttlMs?: number; secret?: string } = {}
) {
  const now = options.now ?? new Date();
  const expiresAt = new Date(
    now.getTime() + (options.ttlMs ?? CODEGEN_SANDBOX_CONTROL_TOKEN_TTL_MS)
  ).toISOString();
  const payload: CodeGenerationSandboxControlTokenPayload = {
    ...input,
    expiresAt,
    nonce: randomBytes(12).toString('hex'),
    typ: 'sandbox_control',
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = base64UrlEncode(
    createHmac('sha256', getCodegenStreamTokenSecret(options.secret))
      .update(encodedPayload)
      .digest()
  );

  return {
    token: `${encodedPayload}.${signature}`,
    expiresAt,
  };
}

export function verifyCodeGenerationSandboxControlToken(
  token: string,
  expected: Pick<CodeGenerationSandboxControlTokenPayload, 'codeGenerationId'>,
  options: { now?: Date; secret?: string } = {}
): CodeGenerationSandboxControlTokenPayload | null {
  const [encodedPayload, signature] = token.split('.');

  if (!encodedPayload || !signature) {
    return null;
  }

  const expectedSignature = base64UrlEncode(
    createHmac('sha256', getCodegenStreamTokenSecret(options.secret))
      .update(encodedPayload)
      .digest()
  );
  const signatureBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expectedSignature);

  if (
    signatureBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(signatureBuffer, expectedBuffer)
  ) {
    return null;
  }

  try {
    const parsed = codeGenerationSandboxControlTokenPayloadSchema.safeParse(
      JSON.parse(base64UrlDecode(encodedPayload))
    );

    if (!parsed.success) {
      return null;
    }

    const payload = parsed.data;

    if (payload.codeGenerationId !== expected.codeGenerationId) {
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
