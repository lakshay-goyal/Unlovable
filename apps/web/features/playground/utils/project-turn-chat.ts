import type { ProjectStreamEvent } from '@repo/types';

export interface PlaygroundChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export type PlaygroundBackendMode = 'project' | 'legacy';

export const WORKING_ON_CHANGE_MESSAGE = 'Working on your change…';
export const APPLYING_CHANGE_MESSAGE = 'Applying your change…';
export const CHANGE_READY_MESSAGE = 'Your change is ready.';
export const CHANGE_ALREADY_IN_PROGRESS_MESSAGE =
  'A change is already in progress. Wait for it to finish, then try again.';
export const COULD_NOT_START_CHANGE_MESSAGE = 'Could not start your change. Please try again.';

const HTTP_CONFLICT = 409;

function appendAssistantMessageOnce(
  messages: PlaygroundChatMessage[],
  id: string,
  content: string,
  createdAt: string
): PlaygroundChatMessage[] {
  const alreadyShown = messages.some((message) => message.id === id);

  if (alreadyShown) {
    return messages;
  }

  return [...messages, { id, role: 'assistant', content, createdAt }];
}

export function applyProjectEventToChatMessages(
  messages: PlaygroundChatMessage[],
  event: ProjectStreamEvent
): PlaygroundChatMessage[] {
  if (event.type === 'turn_started') {
    return appendAssistantMessageOnce(
      messages,
      `turn-${event.turnId}-started`,
      APPLYING_CHANGE_MESSAGE,
      event.createdAt
    );
  }

  if (event.type === 'turn_completed') {
    const summary = event.summary?.trim() ? event.summary : CHANGE_READY_MESSAGE;

    return appendAssistantMessageOnce(
      messages,
      `turn-${event.turnId}-completed`,
      summary,
      event.createdAt
    );
  }

  if (event.type === 'turn_failed') {
    return appendAssistantMessageOnce(
      messages,
      `turn-${event.turnId}-failed`,
      `The change failed: ${event.message}`,
      event.createdAt
    );
  }

  return messages;
}

export function describeCreateTurnFailure(status: number): string {
  if (status === HTTP_CONFLICT) {
    return CHANGE_ALREADY_IN_PROGRESS_MESSAGE;
  }

  return COULD_NOT_START_CHANGE_MESSAGE;
}

export function buildOptimisticSubmissionMessages(
  message: string,
  now: Date
): PlaygroundChatMessage[] {
  const timestamp = now.getTime();
  const createdAt = now.toISOString();

  return [
    { id: `user-${timestamp}`, role: 'user', content: message, createdAt },
    {
      id: `assistant-working-${timestamp}`,
      role: 'assistant',
      content: WORKING_ON_CHANGE_MESSAGE,
      createdAt,
    },
  ];
}

export function selectPlaygroundBackendMode(
  codeGeneration: { projectId?: string | null } | null | undefined
): PlaygroundBackendMode {
  if (codeGeneration?.projectId) {
    return 'project';
  }

  return 'legacy';
}

export function parseProjectStreamEventData(data: string): ProjectStreamEvent | null {
  let parsed: unknown;

  try {
    parsed = JSON.parse(data);
  } catch {
    return null;
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return null;
  }

  if (typeof (parsed as { type?: unknown }).type !== 'string') {
    return null;
  }

  return parsed as ProjectStreamEvent;
}
