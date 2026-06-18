import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export * from './logger';
export type {
  CodeGenerationRequestJob,
  CodeGenerationRestoreWorkerJob,
  CodeGenerationSandboxControlTokenPayload,
  CodeGenerationSandboxStatus,
  CodeGenerationStreamEvent,
  CodeGenerationStreamTokenPayload,
  CodeGenerationWorkerJob,
  CodeGenerationWorkerQueueJob,
  DesignDocument,
  GeneratedCodeAction,
  GeneratedCodeFile,
  GeneratedPlan,
  GeneratedPlanSection,
  PlanMode,
  RetrievedComponent,
  PlanRequestJob,
  PlanStreamEvent,
  PlanStreamTokenPayload,
  PlanWorkerJob,
  QueryMeaning,
  QueryValidationResult,
  QueryValidationStatus,
  TechStack,
} from '@repo/types';
import type {
  CodeGenerationSandboxControlTokenPayload,
  CodeGenerationStreamTokenPayload,
  GeneratedPlan,
  PlanStreamTokenPayload,
} from '@repo/types';

// Import constants from the centralized constants folder
import {
  CODEGEN_EVENTS_CHANNEL,
  CODEGEN_REQUEST_QUEUE,
  CODEGEN_RESTORE_QUEUE,
  CODEGEN_SANDBOX_CONTROL_TOKEN_TTL_MS,
  CODEGEN_STREAM_TOKEN_TTL_MS,
  CODEGEN_WORKER_QUEUE,
  DEFAULT_STREAM_TOKEN_SECRET,
  DEFAULT_CODEGEN_STREAM_SECRET,
  PLAN_EVENTS_CHANNEL,
  PLAN_REQUEST_QUEUE,
  PLAN_STREAM_TOKEN_TTL_MS,
  PLAN_WORKER_QUEUE,
} from '../constants/index';

// Re-export for backward compatibility
export {
  CODEGEN_EVENTS_CHANNEL,
  CODEGEN_REQUEST_QUEUE,
  CODEGEN_RESTORE_QUEUE,
  CODEGEN_SANDBOX_CONTROL_TOKEN_TTL_MS,
  CODEGEN_STREAM_TOKEN_TTL_MS,
  CODEGEN_WORKER_QUEUE,
  PLAN_EVENTS_CHANNEL,
  PLAN_REQUEST_QUEUE,
  PLAN_STREAM_TOKEN_TTL_MS,
  PLAN_WORKER_QUEUE,
};

function getTokenSecret(secret?: string) {
  return (
    secret ??
    process.env.PLAN_STREAM_TOKEN_SECRET ??
    process.env.BETTER_AUTH_SECRET ??
    DEFAULT_STREAM_TOKEN_SECRET
  );
}

function getCodegenTokenSecret(secret?: string) {
  return (
    secret ??
    process.env.CODEGEN_STREAM_TOKEN_SECRET ??
    process.env.PLAN_STREAM_TOKEN_SECRET ??
    process.env.BETTER_AUTH_SECRET ??
    DEFAULT_CODEGEN_STREAM_SECRET
  );
}

function base64UrlEncode(value: string | Buffer) {
  return Buffer.from(value)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function base64UrlDecode(value: string) {
  const padded = value.padEnd(value.length + ((4 - (value.length % 4)) % 4), '=');
  return Buffer.from(padded.replaceAll('-', '+').replaceAll('_', '/'), 'base64').toString('utf8');
}

function signPayload(encodedPayload: string, secret?: string) {
  return base64UrlEncode(
    createHmac('sha256', getTokenSecret(secret)).update(encodedPayload).digest()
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
    const payload = JSON.parse(base64UrlDecode(encodedPayload)) as
      | PlanStreamTokenPayload
      | undefined;

    if (!payload || payload.jobId !== expected.jobId) {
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

export function createCodeGenerationStreamToken(
  input: Pick<CodeGenerationStreamTokenPayload, 'jobId' | 'codeGenerationId' | 'planId' | 'userId'>,
  options: { now?: Date; ttlMs?: number; secret?: string } = {}
) {
  const now = options.now ?? new Date();
  const expiresAt = new Date(
    now.getTime() + (options.ttlMs ?? CODEGEN_STREAM_TOKEN_TTL_MS)
  ).toISOString();
  const payload: CodeGenerationStreamTokenPayload = {
    ...input,
    expiresAt,
    nonce: randomBytes(12).toString('hex'),
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = base64UrlEncode(
    createHmac('sha256', getCodegenTokenSecret(options.secret)).update(encodedPayload).digest()
  );

  return {
    token: `${encodedPayload}.${signature}`,
    expiresAt,
  };
}

export function verifyCodeGenerationStreamToken(
  token: string,
  expected: Pick<CodeGenerationStreamTokenPayload, 'jobId'>,
  options: { now?: Date; secret?: string } = {}
): CodeGenerationStreamTokenPayload | null {
  const [encodedPayload, signature] = token.split('.');

  if (!encodedPayload || !signature) {
    return null;
  }

  const expectedSignature = base64UrlEncode(
    createHmac('sha256', getCodegenTokenSecret(options.secret)).update(encodedPayload).digest()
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
    const payload = JSON.parse(base64UrlDecode(encodedPayload)) as
      | CodeGenerationStreamTokenPayload
      | undefined;

    if (!payload || payload.jobId !== expected.jobId) {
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
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = base64UrlEncode(
    createHmac('sha256', getCodegenTokenSecret(options.secret)).update(encodedPayload).digest()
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
    createHmac('sha256', getCodegenTokenSecret(options.secret)).update(encodedPayload).digest()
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
    const payload = JSON.parse(base64UrlDecode(encodedPayload)) as
      | CodeGenerationSandboxControlTokenPayload
      | undefined;

    if (!payload || payload.codeGenerationId !== expected.codeGenerationId) {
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

export function createEmptyGeneratedPlan(summary: string): GeneratedPlan {
  return {
    title: 'Query processed',
    summary,
    sections: [],
  };
}

export function createInvalidQueryPlan(): GeneratedPlan {
  return {
    title: 'Query not valid',
    summary:
      "The query is not valid. We can't help generate code or a build plan from the provided query.",
    sections: [
      {
        title: 'Unable to generate a plan',
        items: [
          'Please provide a clear website, web app, landing page, screen, component, dashboard, form, layout, or UI generation request.',
        ],
      },
    ],
  };
}
