import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';

import {
  buildEventContext,
  countArtifactActions,
  enqueueStopOfWarmPreviewSafely,
  logFields,
} from './create-job-context';
import * as createJobEvents from './create-job-events';

import type { CodegenCreateJobPayload } from '@repo/shared-types';
import type {
  CreateGenerationJobProcessorDependencies,
  TurnFailure,
} from '@repo/shared-types/code-generation-worker/features/code-generation/create/create-job-processor';
import type { JobHandlerContext } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';
import type { ParsedBoltArtifact } from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';
import type { CommittedRevision } from '@repo/shared-types/project-revisions/revision-types';

export class CreateTurnFinalizer {
  constructor(private readonly dependencies: CreateGenerationJobProcessorDependencies) {}

  async markTurnAndCodeGenerationCompleted(
    payload: CodegenCreateJobPayload,
    context: JobHandlerContext,
    completion: { committed: CommittedRevision; title: string; turnXmlKey: string | null }
  ): Promise<void> {
    // Row first, turn last: the turn is the replay gate, so a throw here still lets a retry finish.
    await this.dependencies.createJobRepository.markCodeGenerationAsCompleted(
      payload.codeGenerationId
    );
    const moved = await this.dependencies.turnRepository.markTurnAsCompleted({
      turnId: payload.turnId,
      resultRevisionId: completion.committed.revisionId,
      assistantSummary: completion.title,
      turnXmlKey: completion.turnXmlKey,
    });
    if (!moved) {
      // The stale reaper may have failed the turn meanwhile; the revision is still saved.
      logGenerationPipelineEvent(
        'warn',
        'codegen.create.turn_no_longer_running',
        logFields(payload, context)
      );
    }
  }

  async announceCreateJobSuccess(
    payload: CodegenCreateJobPayload,
    context: JobHandlerContext,
    success: { committed: CommittedRevision; title: string; artifact: ParsedBoltArtifact }
  ): Promise<void> {
    const eventContext = buildEventContext(this.dependencies, payload, context);
    const { eventPublisher } = this.dependencies;
    await eventPublisher.publishProjectEventSafely(
      createJobEvents.buildRevisionCommittedEvent(eventContext, success.committed)
    );
    await eventPublisher.publishProjectEventSafely(
      createJobEvents.buildTurnCompletedEvent(eventContext, {
        revisionId: success.committed.revisionId,
        summary: success.title,
      })
    );
    await eventPublisher.publishLegacyCodegenEventSafely(
      createJobEvents.buildLegacyCompletedEvent(eventContext, {
        filesCount: success.artifact.files.length,
        actionsCount: countArtifactActions(success.artifact),
      })
    );
  }

  async failCreateTurnWithReason(
    payload: CodegenCreateJobPayload,
    context: JobHandlerContext,
    failure: TurnFailure
  ): Promise<void> {
    // Row first, turn last: the turn is the replay gate, so a throw here still lets a retry finish.
    await this.dependencies.createJobRepository.markCodeGenerationAsFailed({
      codeGenerationId: payload.codeGenerationId,
      message: failure.message,
    });
    const moved = await this.dependencies.turnRepository.markTurnAsFailed({
      turnId: payload.turnId,
      reason: failure.reason,
      message: failure.message,
    });
    if (!moved) {
      // Another attempt completed the turn or the reaper failed it; it already announced the outcome.
      logGenerationPipelineEvent(
        'warn',
        'codegen.create.turn_no_longer_running',
        logFields(payload, context)
      );
      return;
    }
    const createdAt = this.dependencies.clock.now().toISOString();
    await this.dependencies.eventPublisher.publishProjectEventSafely(
      createJobEvents.buildTurnFailedEvent({
        projectId: payload.projectId,
        turnId: payload.turnId,
        reason: failure.reason,
        message: failure.message,
        createdAt,
      })
    );
    await this.dependencies.eventPublisher.publishLegacyCodegenEventSafely(
      createJobEvents.buildLegacyErrorEvent({
        jobId: context.jobId,
        codeGenerationId: payload.codeGenerationId,
        planId: payload.planId,
        workerId: context.workerName,
        message: failure.message,
        createdAt,
      })
    );
    await enqueueStopOfWarmPreviewSafely(this.dependencies.previewJobQueue, payload);
    logGenerationPipelineEvent('warn', 'codegen.create.failed', {
      ...logFields(payload, context),
      reason: failure.reason,
    });
  }
}
