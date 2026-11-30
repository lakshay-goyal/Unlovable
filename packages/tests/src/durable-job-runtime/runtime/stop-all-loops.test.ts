import { describe, expect, test } from 'bun:test';

import { stopAllLoops } from '@repo/durable-job-runtime/src/runtime/stop-all-loops.ts';

describe('stopAllLoops', () => {
  test('a rejecting stop does not skip the other stops, and each failure is reported', async () => {
    const stopped: string[] = [];
    const failures: Array<{ name: string; message: string }> = [];

    await stopAllLoops(
      [
        {
          name: 'codegen',
          stop: async () => {
            throw new Error('drain timed out');
          },
        },
        { name: 'preview', stop: async () => void stopped.push('preview') },
        { name: 'presence', stop: async () => void stopped.push('presence') },
      ],
      (name, error) =>
        failures.push({ name, message: error instanceof Error ? error.message : String(error) })
    );

    expect(stopped).toEqual(['preview', 'presence']);
    expect(failures).toEqual([{ name: 'codegen', message: 'drain timed out' }]);
  });

  test('a stop that throws synchronously is reported, not rethrown', async () => {
    const failures: string[] = [];

    await stopAllLoops(
      [
        {
          name: 'plans',
          stop: () => {
            throw new Error('not started');
          },
        },
      ],
      (name) => failures.push(name)
    );

    expect(failures).toEqual(['plans']);
  });
});
