import { RevisionConflictError } from '@repo/project-revisions';

import { LlmCallFailedError } from '../../llm/llm-types';

import type { CodegenCreateJobPayload } from '@repo/shared-types';
import type { CreateJobEventContext } from '@repo/shared-types/code-generation-worker/features/code-generation/create/create-job-events';
import type {
  CreateGenerationJobProcessorDependencies,
  TurnFailure,
} from '@repo/shared-types/code-generation-worker/features/code-generation/create/create-job-processor';
import type { JobHandlerContext } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';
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
    return {
      reason: 'llm_provider_error',
      message: `The model provider failed: ${error.message}`,
    };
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
