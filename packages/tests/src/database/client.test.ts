import { describe, expect, test } from 'bun:test';

// The client reads DATABASE_URL at import; the pool connects only on the first query, so a
// placeholder is enough and nothing leaves the machine.
process.env.DATABASE_URL ??= 'postgresql://unlovable:unlovable@127.0.0.1:1/unlovable';

const { pool } = await import('@repo/database/src/client.ts');

describe('database pool', () => {
  test('an idle client error is logged instead of crashing the process', () => {
    expect(pool.listenerCount('error')).toBe(1);
    expect(() =>
      pool.emit('error', new Error('terminating connection due to restart'))
    ).not.toThrow();
  });
});
