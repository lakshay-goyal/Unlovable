import { isSandboxPreparingPreview } from '@repo/generation-display-formatters';

import type { CodeGenerationSandboxStatus } from '@repo/shared-types';
import type {
  BuilderChatFileStep,
  BuilderChatPreviewState,
  BuilderChatTurn,
} from '@repo/shared-types/web/features/playground/utils/builder-chat-timeline';

/** What the assistant says in the chat, and whether it is still working. */
export interface AssistantReplyCopy {
  text: string;
  busy: boolean;
}

function countLabel(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

export function isCodegenBusy(status: string): boolean {
  return status === 'queued' || status === 'assigned' || status === 'running';
}

export function isTurnBusy(turn: BuilderChatTurn): boolean {
  return turn.status === 'sending' || turn.status === 'queued' || turn.status === 'running';
}

/** "Created 3 files · updated 2 files", or the count still being written. */
export function describeFileSteps(steps: BuilderChatFileStep[], busy: boolean): string {
  if (busy) {
    const written = steps.filter((step) => step.status === 'done').length;
    return `Writing files · ${written} of ${steps.length} done`;
  }

  const created = steps.filter((step) => step.operation === 'create').length;
  const updated = steps.filter((step) => step.operation === 'update').length;
  const deleted = steps.filter((step) => step.operation === 'delete').length;
  const parts = [
    created ? `created ${countLabel(created, 'file')}` : null,
    updated ? `updated ${countLabel(updated, 'file')}` : null,
    deleted ? `deleted ${countLabel(deleted, 'file')}` : null,
  ].filter((part): part is string => part !== null);
  const text = parts.join(' · ');

  return text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}` : 'No file changes';
}

/** The assistant's reply to the first prompt, from the code generation status. */
export function getCreateTurnReply(input: {
  codegenStatus: string;
  fileCount: number;
  summary: string | null;
}): AssistantReplyCopy {
  switch (input.codegenStatus) {
    case 'queued':
    case 'assigned':
      return { text: 'Got it. Waiting for a free builder to start on your app…', busy: true };
    case 'running':
      return input.fileCount
        ? { text: 'Building your app. Here is every file as I write it:', busy: true }
        : { text: 'Planning the files for your app…', busy: true };
    case 'completed':
      return {
        text:
          input.summary?.trim() ||
          'Your app is ready. Ask me for any change and I will update it here.',
        busy: false,
      };
    case 'failed':
      return { text: 'I could not finish building your app.', busy: false };
    default:
      return { text: 'Here is how I built your app:', busy: false };
  }
}

/** The assistant's reply to a follow-up change, from the turn's progress. */
export function getFollowUpTurnReply(
  turn: BuilderChatTurn,
  streamingSummary: string | null,
  fileCount: number
): AssistantReplyCopy {
  const isRepair = turn.kind === 'repair';

  switch (turn.status) {
    case 'sending':
      return { text: 'Sending your request…', busy: true };
    case 'queued':
      return {
        text: isRepair
          ? 'Your preview hit an error. I will fix it next…'
          : 'Got it. Starting on your change…',
        busy: true,
      };
    case 'running':
      if (streamingSummary) return { text: streamingSummary, busy: true };
      if (fileCount) return { text: 'Making the change:', busy: true };
      return {
        text: isRepair
          ? 'Your preview hit an error. Reading the code to fix it…'
          : 'Reading your project to plan the change…',
        busy: true,
      };
    case 'completed':
      return {
        text: turn.summary?.trim() || streamingSummary || 'Your change is ready.',
        busy: false,
      };
    case 'failed':
      return {
        text: isRepair ? 'I could not fix the preview error.' : 'I could not make this change.',
        busy: false,
      };
  }
}

/** One line about the preview under a reply; null when there is nothing to say yet. */
export function describePreviewProgress(state: BuilderChatPreviewState | null): string | null {
  if (state === 'updating') return 'Updating the preview…';
  if (state === 'ready') return 'Preview is ready.';
  if (state === 'failed') return 'The preview failed to start.';
  return null;
}

/** The first build's preview line, from the sandbox status. */
export function previewStateFromSandboxStatus(
  status: CodeGenerationSandboxStatus | null
): BuilderChatPreviewState | null {
  if (status === 'ready') return 'ready';
  if (status === 'failed') return 'failed';
  if (status && isSandboxPreparingPreview(status)) return 'updating';
  return null;
}
