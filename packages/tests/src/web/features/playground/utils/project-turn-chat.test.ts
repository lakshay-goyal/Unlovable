import { describe, expect, test } from 'bun:test';
import {
  applyProjectEventToChatMessages,
  buildOptimisticSubmissionMessages,
  CHANGE_ALREADY_IN_PROGRESS_MESSAGE,
  COULD_NOT_START_CHANGE_MESSAGE,
  describeCreateTurnFailure,
  parseProjectStreamEventData,
  selectPlaygroundBackendMode,
  WORKING_ON_CHANGE_MESSAGE,
} from 'web/features/playground/utils/project-turn-chat.ts';

import type { ProjectStreamEvent } from '@repo/shared-types';
import type { PlaygroundChatMessage } from '@repo/shared-types/web/features/playground/utils/project-turn-chat';

const PROJECT_ID = 'project-1';
const TURN_ID = 'turn-1';
const CREATED_AT = '2026-11-28T10:00:00.000Z';

function turnStartedEvent(): ProjectStreamEvent {
  return {
    type: 'turn_started',
    projectId: PROJECT_ID,
    turnId: TURN_ID,
    kind: 'edit',
    createdAt: CREATED_AT,
  };
}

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

function turnFailedEvent(message: string): ProjectStreamEvent {
  return {
    type: 'turn_failed',
    projectId: PROJECT_ID,
    turnId: TURN_ID,
    reason: 'llm_timeout',
    message,
    createdAt: CREATED_AT,
  };
}

function assistantContents(messages: PlaygroundChatMessage[]): string[] {
  return messages
    .filter((message) => message.role === 'assistant')
    .map((message) => message.content);
}

describe('applyProjectEventToChatMessages', () => {
  // TP01 (R3, E3)
  test('TP01 a started then completed turn shows two assistant messages and a redelivered completion adds nothing', () => {
    const afterStarted = applyProjectEventToChatMessages([], turnStartedEvent());
    const afterCompleted = applyProjectEventToChatMessages(
      afterStarted,
      turnCompletedEvent('Made the hero darker.')
    );
    const afterDuplicate = applyProjectEventToChatMessages(
      afterCompleted,
      turnCompletedEvent('Made the hero darker.')
    );

    expect(assistantContents(afterCompleted)).toEqual([
      'Applying your change…',
      'Made the hero darker.',
    ]);
    expect(afterCompleted.map((message) => message.id)).toEqual([
      `turn-${TURN_ID}-started`,
      `turn-${TURN_ID}-completed`,
    ]);
    expect(afterDuplicate).toEqual(afterCompleted);
  });

  // TP01 (R3, E3)
  test('TP01 a redelivered turn_started after a reconnect adds no second "Applying" message', () => {
    const once = applyProjectEventToChatMessages([], turnStartedEvent());
    const twice = applyProjectEventToChatMessages(once, turnStartedEvent());

    expect(twice).toEqual(once);
  });

  // TP01 (R3)
  test('TP01 a completed turn without a summary says the change is ready', () => {
    const messages = applyProjectEventToChatMessages([], turnCompletedEvent(null));

    expect(assistantContents(messages)).toEqual(['Your change is ready.']);
  });

  // TP01 (R3)
  test('TP01 events never mutate the messages array they are given', () => {
    const existing: PlaygroundChatMessage[] = [
      { id: 'user-1', role: 'user', content: 'make it blue', createdAt: CREATED_AT },
    ];
    const snapshot = structuredClone(existing);

    applyProjectEventToChatMessages(existing, turnStartedEvent());

    expect(existing).toEqual(snapshot);
  });

  // TP02 (R3)
  test('TP02 a failed turn shows "The change failed: <message>"', () => {
    const messages = applyProjectEventToChatMessages([], turnFailedEvent('The model timed out.'));

    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      id: `turn-${TURN_ID}-failed`,
      role: 'assistant',
      content: 'The change failed: The model timed out.',
    });
  });

  // TP02 (R3)
  test('TP02 an llm_delta event returns the same array unchanged', () => {
    const existing: PlaygroundChatMessage[] = [
      { id: 'user-1', role: 'user', content: 'make it blue', createdAt: CREATED_AT },
    ];
    const deltaEvent: ProjectStreamEvent = {
      type: 'llm_delta',
      projectId: PROJECT_ID,
      turnId: TURN_ID,
      chunkIndex: 0,
      delta: 'partial text',
      createdAt: CREATED_AT,
    };

    expect(applyProjectEventToChatMessages(existing, deltaEvent)).toBe(existing);
  });
});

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

describe('buildOptimisticSubmissionMessages', () => {
  // TP04 (R1)
  test('TP04 a submission shows the user message then "Working on your change…" with timestamp-derived ids', () => {
    const now = new Date('2026-11-28T10:05:00.000Z');

    const messages = buildOptimisticSubmissionMessages('make the hero darker', now);

    expect(WORKING_ON_CHANGE_MESSAGE).toBe('Working on your change…');
    expect(messages.map((message) => [message.role, message.content])).toEqual([
      ['user', 'make the hero darker'],
      ['assistant', WORKING_ON_CHANGE_MESSAGE],
    ]);
    expect(messages[0]?.id).not.toBe(messages[1]?.id);
    for (const message of messages) {
      expect(message.id).toContain(String(now.getTime()));
      expect(message.createdAt).toBe(now.toISOString());
    }
  });
});

describe('selectPlaygroundBackendMode', () => {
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

  // TP11 (R3)
  test.each(['', '   '])(
    'TP11 a completed turn with blank summary %p says the change is ready',
    (summary) => {
      const messages = applyProjectEventToChatMessages([], turnCompletedEvent(summary));

      expect(assistantContents(messages)).toEqual(['Your change is ready.']);
    }
  );

  // TP12 (R3, E3)
  test('TP12 a redelivered turn_failed shows one failure message and returns the same array', () => {
    const once = applyProjectEventToChatMessages([], turnFailedEvent('Edits did not apply.'));
    const twice = applyProjectEventToChatMessages(once, turnFailedEvent('Edits did not apply.'));

    expect(assistantContents(once)).toEqual(['The change failed: Edits did not apply.']);
    expect(twice).toBe(once);
  });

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
