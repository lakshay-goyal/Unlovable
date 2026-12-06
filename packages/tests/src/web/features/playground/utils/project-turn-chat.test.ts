import { describe, expect, test } from 'bun:test';
import {
  CHANGE_ALREADY_IN_PROGRESS_MESSAGE,
  COULD_NOT_START_CHANGE_MESSAGE,
  describeCreateTurnFailure,
  LEGACY_PROJECT_CHANGE_MESSAGE,
  parseProjectStreamEventData,
  selectPlaygroundBackendMode,
} from 'web/features/playground/utils/project-turn-chat.ts';

import type { ProjectStreamEvent } from '@repo/shared-types';

const PROJECT_ID = 'project-1';
const TURN_ID = 'turn-1';
const CREATED_AT = '2026-11-28T10:00:00.000Z';

function turnCompletedEvent(summary: string | null): ProjectStreamEvent {
  return {
    type: 'turn_completed',
    projectId: PROJECT_ID,
    turnId: TURN_ID,
    revisionId: 'revision-2',
    summary,
    createdAt: CREATED_AT,
  };
}

describe('describeCreateTurnFailure', () => {
  // TP03 (R2, E2)
  test('TP03 a 409 answer explains a change is already in progress', () => {
    expect(describeCreateTurnFailure(409)).toBe(CHANGE_ALREADY_IN_PROGRESS_MESSAGE);
    expect(CHANGE_ALREADY_IN_PROGRESS_MESSAGE).toBe(
      'A change is already in progress. Wait for it to finish, then try again.'
    );
  });

  // TP03 (R2)
  test('TP03 any other failure status asks the user to try again', () => {
    expect(describeCreateTurnFailure(500)).toBe(COULD_NOT_START_CHANGE_MESSAGE);
    expect(describeCreateTurnFailure(400)).toBe(COULD_NOT_START_CHANGE_MESSAGE);
    expect(COULD_NOT_START_CHANGE_MESSAGE).toBe('Could not start your change. Please try again.');
  });
});

describe('selectPlaygroundBackendMode', () => {
  test('a change asked of a project-less generation explains that it needs a new build', () => {
    expect(LEGACY_PROJECT_CHANGE_MESSAGE).toContain('Start a new build');
  });

  // TP07 (R5, R7, E8)
  test('TP07 a generation with a projectId uses the project backend', () => {
    expect(selectPlaygroundBackendMode({ projectId: PROJECT_ID })).toBe('project');
  });

  // TP07 (R7, E8)
  test('TP07 a generation without a projectId keeps the legacy behaviour', () => {
    expect(selectPlaygroundBackendMode({ projectId: null })).toBe('legacy');
    expect(selectPlaygroundBackendMode({})).toBe('legacy');
    expect(selectPlaygroundBackendMode(null)).toBe('legacy');
  });
});

describe('parseProjectStreamEventData', () => {
  // TP07 (R3, E4)
  test('TP07 malformed stream data is ignored as null', () => {
    expect(parseProjectStreamEventData('not json')).toBeNull();
  });

  // TP07 (R3, R4)
  test('TP07 a valid project event is returned parsed', () => {
    const event = turnCompletedEvent('Done.');

    expect(parseProjectStreamEventData(JSON.stringify(event))).toEqual(event);
  });

  test('a typed event that breaks the project event contract is ignored as null', () => {
    const missingTurn = { ...turnCompletedEvent('Done.'), turnId: undefined };

    expect(parseProjectStreamEventData(JSON.stringify(missingTurn))).toBeNull();
    expect(parseProjectStreamEventData(JSON.stringify({ type: 'surprise' }))).toBeNull();
  });
});

describe('edge cases found before implementation', () => {
  // TP08 (R3, E4)
  test.each(['null', '42', '"hello"', '[]', '{}', '{"type":123}'])(
    'TP08 stream data %s parses as JSON but is not an event, so it is ignored as null',
    (data) => {
      expect(parseProjectStreamEventData(data)).toBeNull();
    }
  );

  // TP13 (R7, E8)
  test('TP13 an empty or undefined projectId keeps the legacy behaviour', () => {
    expect(selectPlaygroundBackendMode({ projectId: '' })).toBe('legacy');
    expect(selectPlaygroundBackendMode({ projectId: undefined })).toBe('legacy');
    expect(selectPlaygroundBackendMode(undefined)).toBe('legacy');
  });

  // TP14 (R2)
  test('TP14 a network error, an expired session or an odd status all ask the user to try again', () => {
    expect(describeCreateTurnFailure(0)).toBe(COULD_NOT_START_CHANGE_MESSAGE);
    expect(describeCreateTurnFailure(401)).toBe(COULD_NOT_START_CHANGE_MESSAGE);
    expect(describeCreateTurnFailure(4090)).toBe(COULD_NOT_START_CHANGE_MESSAGE);
  });
});
