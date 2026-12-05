import { describe, expect, test } from 'bun:test';

import { parseProjectStreamEvent } from '@repo/validation-schemas/src/events/project-stream-events.ts';

import type { ProjectStreamEvent } from '@repo/shared-types';

const ids = { projectId: 'project-1', createdAt: '2026-11-28T10:00:00.000Z' };

const validEvents: ProjectStreamEvent[] = [
  { type: 'turn_queued', ...ids, turnId: 't-1', kind: 'create' },
  { type: 'turn_started', ...ids, turnId: 't-1', kind: 'edit' },
  { type: 'llm_delta', ...ids, turnId: 't-1', chunkIndex: 0, delta: 'Hello' },
  { type: 'edit_applied', ...ids, turnId: 't-1', path: 'src/App.tsx', strategy: 'fuzzy' },
  { type: 'edit_failed', ...ids, turnId: 't-1', path: 'src/App.tsx', reason: 'no match' },
  {
    type: 'revision_committed',
    ...ids,
    turnId: null,
    revisionId: 'r-2',
    revisionNumber: 2,
    source: 'revert',
    fileCount: 3,
    changedPaths: ['src/App.tsx'],
  },
  { type: 'turn_completed', ...ids, turnId: 't-1', revisionId: null, summary: null },
  { type: 'turn_failed', ...ids, turnId: 't-1', reason: 'llm_timeout', message: 'timed out' },
  { type: 'preview_status', ...ids, revisionId: null, status: 'applying', message: 'Applying' },
  {
    type: 'preview_ready',
    ...ids,
    revisionId: 'r-2',
    sandboxId: 'sb-1',
    previewUrl: 'https://preview.example',
  },
  { type: 'preview_failed', ...ids, revisionId: 'r-2', message: 'build failed', willRepair: true },
  {
    type: 'stage_log',
    ...ids,
    turnId: null,
    stage: 'preview.ensure',
    level: 'warn',
    message: 'slow',
  },
];

describe('project stream event schema', () => {
  test.each(validEvents.map((event) => [event.type, event] as const))(
    'a valid %s event is accepted unchanged',
    (_type, event) => {
      expect(parseProjectStreamEvent(event)).toBe(event);
    }
  );

  test('a turn failure reason outside the known set is rejected at "reason"', () => {
    const event = { type: 'turn_failed', ...ids, turnId: 't-1', reason: 'gremlins', message: 'x' };

    expect(() => parseProjectStreamEvent(event)).toThrow('Stream event is invalid at "reason"');
  });

  test('revision_committed requires turnId to be present (null is allowed, missing is not)', () => {
    const { turnId: _turnId, ...withoutTurnId } = validEvents[5] as Extract<
      ProjectStreamEvent,
      { type: 'revision_committed' }
    >;

    expect(() => parseProjectStreamEvent(withoutTurnId)).toThrow(
      'Stream event is invalid at "turnId"'
    );
  });

  test('an unknown project event type is rejected at "type"', () => {
    expect(() => parseProjectStreamEvent({ type: 'turn_teleported', ...ids })).toThrow(
      'Stream event is invalid at "type"'
    );
  });

  test('a preview_ready event whose previewUrl is not https is rejected at "previewUrl"', () => {
    for (const previewUrl of ['javascript:alert(1)', 'http://preview.example', 'not a url']) {
      const event = {
        type: 'preview_ready',
        ...ids,
        revisionId: 'r-2',
        sandboxId: 'sb-1',
        previewUrl,
      };

      expect(() => parseProjectStreamEvent(event)).toThrow(
        'Stream event is invalid at "previewUrl"'
      );
    }
  });
});
