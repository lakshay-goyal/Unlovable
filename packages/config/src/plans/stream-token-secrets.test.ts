import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { DEFAULT_CODEGEN_STREAM_SECRET, DEFAULT_STREAM_TOKEN_SECRET } from '../constants/auth';
import { createCodeGenerationStreamToken, verifyCodeGenerationStreamToken } from './index';
import { getCodegenStreamTokenSecret, getPlanStreamTokenSecret } from './stream-token-secrets';

const secretNames = [
  'CODEGEN_STREAM_TOKEN_SECRET',
  'PLAN_STREAM_TOKEN_SECRET',
  'BETTER_AUTH_SECRET',
] as const;
let savedEnvironment: Record<string, string | undefined> = {};

beforeEach(() => {
  savedEnvironment = Object.fromEntries(secretNames.map((name) => [name, process.env[name]]));
  for (const name of secretNames) delete process.env[name];
});

afterEach(() => {
  for (const name of secretNames) {
    if (savedEnvironment[name] === undefined) delete process.env[name];
    else process.env[name] = savedEnvironment[name];
  }
});

describe('stream token secrets', () => {
  // TP36 (R14, E12)
  test('TP36 a codegen token signed with CODEGEN_STREAM_TOKEN_SECRET still verifies after the move', () => {
    process.env.CODEGEN_STREAM_TOKEN_SECRET = 'codegen-secret';
    const { token } = createCodeGenerationStreamToken({
      jobId: 'job-1',
      codeGenerationId: 'cg-1',
      planId: 'plan-1',
      userId: 'user-1',
    });

    expect(verifyCodeGenerationStreamToken(token, { jobId: 'job-1' })?.codeGenerationId).toBe(
      'cg-1'
    );
    expect(
      verifyCodeGenerationStreamToken(token, { jobId: 'job-1' }, { secret: 'codegen-secret' })
    ).not.toBeNull();
  });

  test('TP36 the codegen secret falls back codegen → plan → auth → default', () => {
    expect(getCodegenStreamTokenSecret()).toBe(DEFAULT_CODEGEN_STREAM_SECRET);
    process.env.BETTER_AUTH_SECRET = 'auth-secret';
    expect(getCodegenStreamTokenSecret()).toBe('auth-secret');
    process.env.PLAN_STREAM_TOKEN_SECRET = 'plan-secret';
    expect(getCodegenStreamTokenSecret()).toBe('plan-secret');
    process.env.CODEGEN_STREAM_TOKEN_SECRET = 'codegen-secret';
    expect(getCodegenStreamTokenSecret()).toBe('codegen-secret');
    expect(getCodegenStreamTokenSecret('override')).toBe('override');
  });

  test('TP36 the plan secret falls back plan → auth → default and ignores the codegen secret', () => {
    process.env.CODEGEN_STREAM_TOKEN_SECRET = 'codegen-secret';
    expect(getPlanStreamTokenSecret()).toBe(DEFAULT_STREAM_TOKEN_SECRET);
    process.env.BETTER_AUTH_SECRET = 'auth-secret';
    expect(getPlanStreamTokenSecret()).toBe('auth-secret');
    process.env.PLAN_STREAM_TOKEN_SECRET = 'plan-secret';
    expect(getPlanStreamTokenSecret()).toBe('plan-secret');
    expect(getPlanStreamTokenSecret('override')).toBe('override');
  });
});
