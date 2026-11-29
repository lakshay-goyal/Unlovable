import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import {
  DEFAULT_CODEGEN_STREAM_SECRET,
  DEFAULT_STREAM_TOKEN_SECRET,
} from '@repo/service-integrations/src/constants/auth.ts';
import { MissingRequiredSecretsError } from '@repo/service-integrations/src/env/required-secrets.ts';
import {
  createCodeGenerationStreamToken,
  verifyCodeGenerationStreamToken,
} from '@repo/service-integrations/src/plans/index.ts';
import {
  getCodegenStreamTokenSecret,
  getPlanStreamTokenSecret,
} from '@repo/service-integrations/src/plans/stream-token-secrets.ts';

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

describe('stream token secrets in production (spec 14)', () => {
  // TP05 (R4, E7)
  test('TP05 production codegen getter falls back to the plan secret and never to the public default', () => {
    expect(
      getCodegenStreamTokenSecret(undefined, {
        NODE_ENV: 'production',
        PLAN_STREAM_TOKEN_SECRET: 'plan-secret-from-environment',
      })
    ).toBe('plan-secret-from-environment');

    let error: unknown;
    try {
      getCodegenStreamTokenSecret(undefined, { NODE_ENV: 'production' });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(MissingRequiredSecretsError);
    expect((error as MissingRequiredSecretsError).problemVariableNames).toEqual([
      'CODEGEN_STREAM_TOKEN_SECRET',
    ]);
  });

  test('TP05 production plan getter with nothing set throws naming PLAN_STREAM_TOKEN_SECRET', () => {
    let error: unknown;
    try {
      getPlanStreamTokenSecret(undefined, { NODE_ENV: 'production' });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(MissingRequiredSecretsError);
    expect((error as MissingRequiredSecretsError).problemVariableNames).toEqual([
      'PLAN_STREAM_TOKEN_SECRET',
    ]);
  });

  // TP06 (R5, E6)
  test('TP06 development getters keep the fallback order read from the injected environment', () => {
    expect(getPlanStreamTokenSecret(undefined, { NODE_ENV: 'development' })).toBe(
      DEFAULT_STREAM_TOKEN_SECRET
    );
    expect(getCodegenStreamTokenSecret(undefined, { NODE_ENV: 'development' })).toBe(
      DEFAULT_CODEGEN_STREAM_SECRET
    );
    const onlyAuthSecret = { NODE_ENV: 'development', BETTER_AUTH_SECRET: 'auth-only-secret' };
    expect(getPlanStreamTokenSecret(undefined, onlyAuthSecret)).toBe('auth-only-secret');
    expect(getCodegenStreamTokenSecret(undefined, onlyAuthSecret)).toBe('auth-only-secret');
  });

  // TP19 (R4) — docker compose passes `${VAR}` as "" when unset; blank must not become the signing key.
  test('TP19 production getters treat blank secrets as missing and throw', () => {
    const blankEnvironment = {
      NODE_ENV: 'production',
      CODEGEN_STREAM_TOKEN_SECRET: '',
      PLAN_STREAM_TOKEN_SECRET: '   ',
      BETTER_AUTH_SECRET: '',
    };

    expect(() => getCodegenStreamTokenSecret(undefined, blankEnvironment)).toThrow(
      MissingRequiredSecretsError
    );
    expect(() => getPlanStreamTokenSecret(undefined, blankEnvironment)).toThrow(
      MissingRequiredSecretsError
    );
  });

  // TP20 (R4) — a variable set to the repo's public default string is not a configured secret.
  test('TP20 production getters refuse a variable whose value is the public development default', () => {
    expect(() =>
      getCodegenStreamTokenSecret(undefined, {
        NODE_ENV: 'production',
        BETTER_AUTH_SECRET: DEFAULT_CODEGEN_STREAM_SECRET,
      })
    ).toThrow(MissingRequiredSecretsError);
    expect(() =>
      getPlanStreamTokenSecret(undefined, {
        NODE_ENV: 'production',
        PLAN_STREAM_TOKEN_SECRET: DEFAULT_STREAM_TOKEN_SECRET,
      })
    ).toThrow(MissingRequiredSecretsError);
  });
});
