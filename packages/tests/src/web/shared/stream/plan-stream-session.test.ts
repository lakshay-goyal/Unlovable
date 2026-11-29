import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import {
  readPlanStreamSession,
  removePlanStreamSession,
  writePlanStreamSession,
} from 'web/shared/stream/plan-stream-session.ts';

const stream = { url: 'wss://plans/ws', token: 'tok', expiresAt: '2026-11-29T11:00:00.000Z' };

function memorySessionStorage() {
  const values = new Map<string, string>();

  return {
    values,
    storage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
      removeItem: (key: string) => {
        values.delete(key);
      },
    },
  };
}

const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');

function installSessionStorage(value: unknown) {
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get: () => value });
}

afterEach(() => {
  if (originalDescriptor) {
    Object.defineProperty(globalThis, 'sessionStorage', originalDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, 'sessionStorage');
  }
});

describe('plan stream session', () => {
  let values: Map<string, string>;

  beforeEach(() => {
    const memory = memorySessionStorage();
    values = memory.values;
    installSessionStorage(memory.storage);
  });

  test('round-trips the stream under plan-stream:<jobId>', () => {
    writePlanStreamSession('job-1', stream);

    expect(values.has('plan-stream:job-1')).toBe(true);
    expect(readPlanStreamSession('job-1')).toEqual(stream);
  });

  test('writes only url, token and expiresAt', () => {
    writePlanStreamSession('job-1', { ...stream, extra: 'x' } as typeof stream);

    expect(JSON.parse(values.get('plan-stream:job-1') ?? '{}')).toEqual(stream);
  });

  test('returns null for a missing or corrupt entry', () => {
    values.set('plan-stream:bad', '{nope');

    expect(readPlanStreamSession('missing')).toBeNull();
    expect(readPlanStreamSession('bad')).toBeNull();
  });

  test('remove deletes the entry', () => {
    writePlanStreamSession('job-1', stream);

    removePlanStreamSession('job-1');

    expect(readPlanStreamSession('job-1')).toBeNull();
  });
});

describe('plan stream session without usable storage', () => {
  test('blocked storage never throws', () => {
    installSessionStorage({
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    });

    expect(() => writePlanStreamSession('job-1', stream)).not.toThrow();
    expect(readPlanStreamSession('job-1')).toBeNull();
    expect(() => removePlanStreamSession('job-1')).not.toThrow();
  });
});
