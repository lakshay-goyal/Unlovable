import { RevisionConflictError } from '@repo/project-revisions';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { buildPreviewStopAfterFailedCreateJobId } from '@repo/utils/constants';
import { MODEL_PROVIDER_FAILED_MESSAGE } from '@repo/utils/constants/services/code-generation-worker';

import { LlmCallFailedError } from '../../llm/llm-types';

import type { CodegenCreateJobPayload, PreviewJobPayload } from '@repo/shared-types';
import type { CreateJobEventContext } from '@repo/shared-types/code-generation-worker/features/code-generation/create/create-job-events';
import type {
  CreateGenerationJobProcessorDependencies,
  TurnFailure,
} from '@repo/shared-types/code-generation-worker/features/code-generation/create/create-job-processor';
import type {
  JobHandlerContext,
  JobQueueProducer,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';
import type { ParsedBoltArtifact } from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';
export function mapCreateJobErrorToTurnFailure(error: unknown): TurnFailure | null {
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
        message: 'The model reply was too long and got cut off. Try a smaller request.',
      };
    }
    logGenerationPipelineEvent('error', 'codegen.create.llm_provider_error', {
      error: error.message,
    });
    return { reason: 'llm_provider_error', message: MODEL_PROVIDER_FAILED_MESSAGE };
  }
  if (error instanceof RevisionConflictError) {
    return {
      reason: 'conflict',
      message: 'The project changed while this generation was running.',
    };
  }
  return null;
}

export function countArtifactActions(artifact: ParsedBoltArtifact): number {
  return artifact.files.length + artifact.shellCommands.length;
}

export function buildEventContext(
  dependencies: CreateGenerationJobProcessorDependencies,
  payload: CodegenCreateJobPayload,
  context: JobHandlerContext
): CreateJobEventContext {
  return {
    payload,
    jobId: context.jobId,
    workerName: context.workerName,
    createdAt: dependencies.clock.now().toISOString(),
  };
}

export function logFields(payload: CodegenCreateJobPayload, context: JobHandlerContext) {
  return {
    jobId: context.jobId,
    projectId: payload.projectId,
    turnId: payload.turnId,
    codeGenerationId: payload.codeGenerationId,
    workerName: context.workerName,
  };
}

/**
 * A create turn that failed never shows a revision, so the sandbox warmed for it (a `creating`
 * session the keep-alive sweep extends forever) must be released. Queued as a normal
 * `preview.stop`, so it waits for the preview lock if the warm job is still running. A failing
 * queue is only logged: the turn has already failed.
 */
export async function enqueueStopOfWarmPreviewSafely(
  previewJobQueue: JobQueueProducer<PreviewJobPayload>,
  turn: { projectId: string; userId: string; turnId: string }
): Promise<void> {
  try {
    await previewJobQueue.enqueueJob({
      jobId: buildPreviewStopAfterFailedCreateJobId(turn.projectId, turn.turnId),
      payload: {
        kind: 'preview.stop',
        projectId: turn.projectId,
        userId: turn.userId,
        reason: 'create_failed',
      },
    });
  } catch (error) {
    logGenerationPipelineEvent('warn', 'codegen.create.preview_stop_enqueue_failed', {
      projectId: turn.projectId,
      turnId: turn.turnId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
