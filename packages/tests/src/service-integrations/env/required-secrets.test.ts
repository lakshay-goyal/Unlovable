import { describe, expect, test } from 'bun:test';

import { DEFAULT_CODEGEN_STREAM_SECRET } from '@repo/service-integrations/src/constants/auth.ts';
import {
  assertRequiredSecretsArePresent,
  findProblemSecretNames,
  MissingRequiredSecretsError,
  UnknownServiceNameError,
} from '@repo/service-integrations/src/env/required-secrets.ts';

const strongSecret = 'a'.repeat(32);
const thirtyOneCharacterSecret = 'b'.repeat(31);

function captureError(run: () => void): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('required secrets', () => {
  // TP01 (R1, E1, E2, E4)
  test('TP01 production backend lists the missing, default-valued and too-short secrets by name only', () => {
    const environment = {
      NODE_ENV: 'production',
      // BETTER_AUTH_SECRET missing
      PLAN_STREAM_TOKEN_SECRET: thirtyOneCharacterSecret,
      CODEGEN_STREAM_TOKEN_SECRET: DEFAULT_CODEGEN_STREAM_SECRET,
    };

    const error = captureError(() =>
      assertRequiredSecretsArePresent('backend', environment, () => undefined)
    );

    expect(error).toBeInstanceOf(MissingRequiredSecretsError);
    const missing = error as MissingRequiredSecretsError;
    expect(missing.serviceName).toBe('backend');
    expect(missing.problemVariableNames).toEqual([
      'BETTER_AUTH_SECRET',
      'PLAN_STREAM_TOKEN_SECRET',
      'CODEGEN_STREAM_TOKEN_SECRET',
    ]);
    expect(missing.message).toContain('BETTER_AUTH_SECRET');
    expect(missing.message).not.toContain(thirtyOneCharacterSecret.slice(0, 8));
    expect(missing.message).not.toContain(DEFAULT_CODEGEN_STREAM_SECRET);
    expect(missing.message).not.toContain('unlovable-dev');
  });

  test('TP01 a 32-character token secret is accepted', () => {
    expect(
      findProblemSecretNames({
        serviceName: 'codegen-orchestrator',
        environment: { CODEGEN_STREAM_TOKEN_SECRET: strongSecret },
      })
    ).toEqual([]);
    expect(
      findProblemSecretNames({
        serviceName: 'codegen-orchestrator',
        environment: { CODEGEN_STREAM_TOKEN_SECRET: thirtyOneCharacterSecret },
      })
    ).toEqual(['CODEGEN_STREAM_TOKEN_SECRET']);
  });

  // TP02 (R1, E3)
  test('TP02 production codegeneration with every variable set and short API keys boots', () => {
    const environment = {
      NODE_ENV: 'production',
      CODEGEN_STREAM_TOKEN_SECRET: strongSecret,
      E2B_API_KEY: 'e2b',
      OPENROUTER_API_KEY: 'or',
      DATABASE_URL: 'postgres://x',
    };

    expect(
      captureError(() =>
        assertRequiredSecretsArePresent('codegeneration', environment, () => undefined)
      )
    ).toBeUndefined();
    expect(findProblemSecretNames({ serviceName: 'codegeneration', environment })).toEqual([]);
  });

  // TP03 (R2, E5)
  test('TP03 an unknown service name throws in development and names the service', () => {
    const error = captureError(() =>
      assertRequiredSecretsArePresent('codegen', { NODE_ENV: 'development' }, () => undefined)
    );

    expect(error).toBeInstanceOf(UnknownServiceNameError);
    expect((error as Error).message).toContain('"codegen"');
    expect((error as Error).message).toContain('codegeneration');
  });

  // TP04 (R3, E6)
  test('TP04 development with no secrets returns and warns once with the missing names', () => {
    const warnings: string[] = [];

    const error = captureError(() =>
      assertRequiredSecretsArePresent('backend', { NODE_ENV: 'development' }, (message) =>
        warnings.push(message)
      )
    );

    expect(error).toBeUndefined();
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('config.secrets.missing_in_development');
    for (const name of [
      'BETTER_AUTH_SECRET',
      'PLAN_STREAM_TOKEN_SECRET',
      'CODEGEN_STREAM_TOKEN_SECRET',
    ]) {
      expect(warnings[0]).toContain(name);
    }
  });
});
