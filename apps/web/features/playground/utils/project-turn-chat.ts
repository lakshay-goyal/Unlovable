import { parseProjectStreamMessage } from '../../../shared/stream/parse-stream-message';

import type { ProjectStreamEvent } from '@repo/shared-types';
import type { PlaygroundBackendMode } from '@repo/shared-types/web/features/playground/utils/project-turn-chat';

export const CHANGE_ALREADY_IN_PROGRESS_MESSAGE =
  'A change is already in progress. Wait for it to finish, then try again.';
export const COULD_NOT_START_CHANGE_MESSAGE = 'Could not start your change. Please try again.';
export const LEGACY_PROJECT_CHANGE_MESSAGE =
  'This project was built before follow-up changes were supported. Start a new build from your plan to make changes.';

const HTTP_CONFLICT = 409;

export function describeCreateTurnFailure(status: number): string {
  if (status === HTTP_CONFLICT) {
    return CHANGE_ALREADY_IN_PROGRESS_MESSAGE;
  }

  return COULD_NOT_START_CHANGE_MESSAGE;
}

export function selectPlaygroundBackendMode(
  codeGeneration: { projectId?: string | null } | null | undefined
): PlaygroundBackendMode {
  if (codeGeneration?.projectId) {
    return 'project';
  }

  return 'legacy';
}

/** Parses one project SSE message; null when it is not JSON or breaks the event contract. */
export function parseProjectStreamEventData(data: string): ProjectStreamEvent | null {
  return parseProjectStreamMessage(data);
}
