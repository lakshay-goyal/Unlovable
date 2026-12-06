import { PermanentJobFailure } from '@repo/durable-job-runtime';
import { EmptyRevisionError, RevisionConflictError } from '@repo/project-revisions';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import {
  EditApplyFailedError,
  NoChangesProposedError,
} from '@repo/shared-types/code-generation-worker/features/edits/edit-turn-shared-steps';
import {
  PROJECT_CHANGED_MESSAGE,
  EDITS_CHANGED_NOTHING_MESSAGE,
  MODEL_PROVIDER_FAILED_MESSAGE,
} from '@repo/utils/constants/services/code-generation-worker';

import { LlmCallFailedError } from '../llm/llm-types';

import { EDIT_CONTINUATION_BOUNDARY_TAG } from './edit-prompts';

import type { EditTurnJobProcessorDependencies } from './edit-turn-dependencies';
import type { ProjectRecord, TurnRecord } from '../turns/turn-repository';
import type { ProjectStreamEvent, TurnFailureReason } from '@repo/shared-types';
import type { EditTurnDescription } from '@repo/shared-types/code-generation-worker/features/edits/edit-turn-shared-steps';
import type { LlmCallPurpose } from '@repo/shared-types/code-generation-worker/features/llm/llm-types';
import type { TurnStartResult } from '@repo/shared-types/code-generation-worker/features/turns/turn-repository';
import type { RevisionFile } from '@repo/shared-types/project-revisions/revision-types';

export {
  EditApplyFailedError,
  NoChangesProposedError,
} from '@repo/shared-types/code-generation-worker/features/edits/edit-turn-shared-steps';
/**
 * Steps shared by the edit and repair processors (spec 07): typed failures, the error → turn-failure
 * mapping, the replay guard, the HEAD check, thread history, the streamed main model call and the
 * failure path. The commit-side steps live in `edit-turn-commit-steps.ts`.
 */

export { NO_CHANGE_PROPOSED_MESSAGE } from '@repo/utils/constants/services/code-generation-worker';
export { EDITS_CHANGED_NOTHING_MESSAGE } from '@repo/utils/constants/services/code-generation-worker';

export function logStageFor(turn: EditTurnDescription, event: string): string {
  return `codegen.${turn.kind}.${event}`;
}

/** Maps a known failure to the turn's failure reason and message; null means "rethrow, let the queue retry". */
function mapEditJobErrorToTurnFailure(
  error: unknown
): { reason: TurnFailureReason; message: string } | null {
  if (error instanceof LlmCallFailedError) {
    if (error.reason === 'idle_timeout' || error.reason === 'total_timeout') {
      return {
        reason: 'llm_timeout',
        message: 'The model took too long to answer. Please try again.',
      };
    }
    if (error.reason === 'truncated') {
      return {
        reason: 'llm_truncated',
        message: 'The model reply was cut off. Try a smaller request.',
      };
    }
    logGenerationPipelineEvent('error', 'codegen.edit.llm_provider_error', {
      error: error.message,
    });
    return { reason: 'llm_provider_error', message: MODEL_PROVIDER_FAILED_MESSAGE };
  }
  if (error instanceof RevisionConflictError)
    return { reason: 'conflict', message: PROJECT_CHANGED_MESSAGE };
  if (error instanceof EditApplyFailedError)
    return { reason: 'edit_apply_failed', message: error.message };
  if (error instanceof NoChangesProposedError)
    return { reason: 'no_changes', message: error.message };
  if (error instanceof EmptyRevisionError)
    return { reason: 'no_changes', message: EDITS_CHANGED_NOTHING_MESSAGE };
  return null;
}

/** Paths added, removed or changed between two file sets, sorted. */
export function listChangedPathsBetweenFileSets(
  baseFiles: RevisionFile[],
  nextFiles: RevisionFile[]
): string[] {
  const baseContentByPath = new Map(baseFiles.map((file) => [file.path, file.content]));
  const nextContentByPath = new Map(nextFiles.map((file) => [file.path, file.content]));
  const allPaths = new Set([...baseContentByPath.keys(), ...nextContentByPath.keys()]);
  return [...allPaths]
    .filter((path) => baseContentByPath.get(path) !== nextContentByPath.get(path))
    .sort();
}

export async function publishTurnEvent(
  dependencies: EditTurnJobProcessorDependencies,
  event: ProjectStreamEvent
): Promise<void> {
  await dependencies.eventPublisher.publishProjectEventSafely(event);
}

export function nowAsText(dependencies: EditTurnJobProcessorDependencies): string {
  return dependencies.clock.now().toISOString();
}

/**
 * queued → running. Returns null when the job must do nothing (turn already finished, R2).
 * 'already_running' is a re-delivery after a crash; the job carries on so it can finish the turn.
 */
export async function markTurnRunningOrSkipReplay(
  dependencies: EditTurnJobProcessorDependencies,
  turn: EditTurnDescription
): Promise<TurnStartResult | null> {
  const startResult = await dependencies.turnRepository.markTurnAsRunningIfStillQueued(turn.turnId);
  if (startResult === 'missing') {
    throw new PermanentJobFailure(`Turn ${turn.turnId} does not exist.`);
  }
  if (startResult === 'already_finished') {
    logGenerationPipelineEvent('info', logStageFor(turn, 'replay_skipped'), {
      turnId: turn.turnId,
    });
    return null;
  }
  return startResult;
}

export async function loadProjectOrFailPermanently(
  dependencies: EditTurnJobProcessorDependencies,
  projectId: string
): Promise<ProjectRecord> {
  const project = await dependencies.turnRepository.findProjectById(projectId);
  if (!project) throw new PermanentJobFailure(`Project ${projectId} does not exist.`);
  return project;
}

/** R3: the job was planned on top of `baseRevisionId`; if HEAD moved, its edits no longer fit. */
export function assertProjectHeadIsStillTheBaseRevision(
  project: ProjectRecord,
  baseRevisionId: string
): void {
  if (project.headRevisionId !== baseRevisionId) {
    throw new RevisionConflictError(PROJECT_CHANGED_MESSAGE);
  }
}

/** The last `limit` turns of the thread before the current one, oldest first (R6). */
export async function loadThreadHistoryTurns(
  dependencies: EditTurnJobProcessorDependencies,
  input: { threadId: string; turnId: string; limit: number }
): Promise<TurnRecord[]> {
  if (input.limit <= 0) return [];
  const newestFirst = await dependencies.turnRepository.listRecentTurnsForThread({
    threadId: input.threadId,
    limit: input.limit + 1,
  });
  const earlierTurns = newestFirst
    .filter((record) => record.id !== input.turnId)
    .slice(0, input.limit);
  return earlierTurns.reverse();
}

/** The main model call; every streamed delta becomes an `llm_delta` project event (R7). */
export async function streamEditReplyFromModel(
  dependencies: EditTurnJobProcessorDependencies,
  turn: EditTurnDescription,
  request: {
    purpose: LlmCallPurpose;
    promptVersion: string;
    systemPrompt: string;
    userMessage: string;
  }
): Promise<string> {
  const { configuration } = dependencies;
  const result = await dependencies.llmStreamClient.streamChatCompletion(
    {
      purpose: request.purpose,
      promptVersion: request.promptVersion,
      model: configuration.editModel,
      fallbackModel: configuration.fallbackModel,
      messages: [
        { role: 'system', content: request.systemPrompt },
        { role: 'user', content: request.userMessage },
      ],
      temperature: configuration.codegenTemperature,
      maxOutputTokens: null,
      turnId: turn.turnId,
      codeGenerationId: null,
      continuationBoundaryTag: EDIT_CONTINUATION_BOUNDARY_TAG,
    },
    {
      onTextDelta: async (delta, chunkIndex) => {
        await publishTurnEvent(dependencies, {
          type: 'llm_delta',
          projectId: turn.projectId,
          turnId: turn.turnId,
          chunkIndex,
          delta,
          createdAt: nowAsText(dependencies),
        });
      },
    }
  );
  return result.text;
}

/** R15: marks the turn failed with a typed reason and tells the client. */
async function failTurnWithReason(
  dependencies: EditTurnJobProcessorDependencies,
  turn: EditTurnDescription,
  failure: { reason: TurnFailureReason; message: string }
): Promise<void> {
  const moved = await dependencies.turnRepository.markTurnAsFailed({
    turnId: turn.turnId,
    ...failure,
  });
  if (!moved) {
    // Another attempt finished the turn or the reaper failed it; that outcome was already announced.
    logGenerationPipelineEvent('warn', logStageFor(turn, 'turn_no_longer_running'), {
      turnId: turn.turnId,
      reason: failure.reason,
    });
    return;
  }
  logGenerationPipelineEvent('warn', logStageFor(turn, 'failed'), {
    turnId: turn.turnId,
    reason: failure.reason,
  });
  await publishTurnEvent(dependencies, {
    type: 'turn_failed',
    projectId: turn.projectId,
    turnId: turn.turnId,
    reason: failure.reason,
    message: failure.message,
    createdAt: nowAsText(dependencies),
  });
}

/** Runs the turn's work; a known failure fails the turn, anything else is rethrown for a retry. */
export async function runTurnAndFailItOnKnownErrors(
  dependencies: EditTurnJobProcessorDependencies,
  turn: EditTurnDescription,
  work: () => Promise<void>
): Promise<void> {
  try {
    await work();
  } catch (error) {
    const failure = mapEditJobErrorToTurnFailure(error);
    if (failure === null) throw error;
    await failTurnWithReason(dependencies, turn, failure);
  }
}
