import { describe, expect, test } from 'bun:test';

import { readNumberEnv } from '@repo/utils/env/numeric-env';

describe('readNumberEnv', () => {
  test('uses the default for a blank value instead of parsing it as 0', () => {
    expect(readNumberEnv('', 32)).toBe(32);
    expect(readNumberEnv('  ', 32)).toBe(32);
  });

  test('uses the default for an unset value', () => {
    expect(readNumberEnv(undefined, 64)).toBe(64);
  });

  test('parses an explicit value, including an explicit 0', () => {
    expect(readNumberEnv('12', 32)).toBe(12);
    expect(readNumberEnv('0', 32)).toBe(0);
  });
});
