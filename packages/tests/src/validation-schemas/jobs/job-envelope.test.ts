import { describe, expect, test } from 'bun:test';

import { parseJobEnvelope } from '@repo/validation-schemas/src/jobs/job-envelope.ts';

function validEnvelope(): Record<string, unknown> {
  return {
    jobId: 'job-1',
    attempt: 1,
    enqueuedAt: '2026-11-28T10:00:00.000Z',
    availableAt: '2026-11-28T10:00:00.000Z',
    traceId: 'trace-1',
    payload: { kind: 'plan.generate' },
  };
}

describe('job envelope schema', () => {
  test('a well-formed envelope is returned unchanged, extra keys included', () => {
    const envelope = { ...validEnvelope(), addedByNewerProducer: true };

    expect(parseJobEnvelope(envelope)).toBe(envelope as never);
  });

  test('a null payload is still a present payload', () => {
    expect(parseJobEnvelope({ ...validEnvelope(), payload: null })).not.toBeNull();
  });

  test.each([
    ['an empty jobId', { jobId: '' }],
    ['a zero attempt', { attempt: 0 }],
    ['a fractional attempt', { attempt: 1.5 }],
    ['a string attempt', { attempt: '1' }],
    ['a numeric enqueuedAt', { enqueuedAt: 5 }],
    ['a missing availableAt', { availableAt: undefined }],
    ['a missing traceId', { traceId: undefined }],
    ['a missing payload', { payload: undefined }],
  ])('an envelope with %s is rejected', (_label, override) => {
    expect(parseJobEnvelope({ ...validEnvelope(), ...override })).toBeNull();
  });

  test.each([null, 'job-1', 42, [validEnvelope()]].map((value) => [value] as const))(
    'a value that is not an envelope object (%p) is rejected',
    (raw) => {
      expect(parseJobEnvelope(raw)).toBeNull();
    }
  );
});
