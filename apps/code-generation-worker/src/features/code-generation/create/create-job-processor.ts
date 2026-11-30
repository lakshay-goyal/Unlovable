import { PermanentJobFailure } from '@repo/durable-job-runtime';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { PREVIEW_ENSURE_DEDUPLICATE_SECONDS, buildPreviewEnsureJobId } from '@repo/utils/constants';
import { getCodegenPreviewTemplate } from '@repo/utils/constants/generation/codegen';
import {
  PREVIEW_UNSUPPORTED_MESSAGE,
  NO_FILES_MESSAGE,
} from '@repo/utils/constants/services/code-generation-worker';

import { buildEventContext, logFields, mapCreateJobErrorToTurnFailure } from './create-job-context';
import * as createJobEvents from './create-job-events';
import { buildProductionCreateJobProcessorDependencies } from './create-job-production-wiring';
import { CreateReplyStreamer } from './create-reply-streamer';
import { CreateRevisionCommitter } from './create-revision-committer';
import { CreateTurnFinalizer } from './create-turn-finalizer';

import type { CodegenCreateJobPayload, PreviewJobPayload } from '@repo/shared-types';
import type { CreateGenerationJobProcessorDependencies } from '@repo/shared-types/code-generation-worker/features/code-generation/create/create-job-processor';
import type {
  EnqueueJobInput,
  JobHandlerContext,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

export class CreateGenerationJobProcessor {
  private readonly finalizer: CreateTurnFinalizer;
  private readonly reply: CreateReplyStreamer;
  private readonly revisions: CreateRevisionCommitter;

  constructor(private readonly dependencies: CreateGenerationJobProcessorDependencies) {
    this.finalizer = new CreateTurnFinalizer(dependencies);
    this.reply = new CreateReplyStreamer(dependencies);
    this.revisions = new CreateRevisionCommitter(dependencies);
  }

  async processCreateJob(
    payload: CodegenCreateJobPayload,
    context: JobHandlerContext
  ): Promise<void> {
    // Step 1: move the turn to running, or stop when this job was already handled.
    const shouldContinue = await this.markTurnRunningOrSkipReplay(payload, context);
    if (!shouldContinue) return;

    // Step 2: tell the legacy row and both event streams that work started.
    await this.markCodeGenerationRunningAndAnnounceStart(payload, context);

    // Step 3: boot the preview sandbox while the model writes (or say there is no preview).
    const hasPreviewTemplate = await this.startWarmingPreviewSandbox(payload, context);

    // Step 4: generate, commit and finish; only infrastructure errors leave this method.
    try {
      await this.generateAndCommitFullApp(payload, context, hasPreviewTemplate);
    } catch (error) {
      const failure = mapCreateJobErrorToTurnFailure(error);
      if (failure === null) throw error;
      await this.finalizer.failCreateTurnWithReason(payload, context, failure);
    }
  }

  private async markTurnRunningOrSkipReplay(
    payload: CodegenCreateJobPayload,
    context: JobHandlerContext
  ): Promise<boolean> {
    const turnStart = await this.dependencies.turnRepository.markTurnAsRunningIfStillQueued(
      payload.turnId
    );
    if (turnStart === 'missing') {
      throw new PermanentJobFailure(`Turn ${payload.turnId} does not exist.`);
    }
    if (turnStart === 'already_finished') {
      logGenerationPipelineEvent(
        'info',
        'codegen.create.replay_skipped',
        logFields(payload, context)
      );
      return false;
    }
    // 'already_running' means a crashed attempt is being retried; the idempotent commit handles it.
    logGenerationPipelineEvent('info', 'codegen.create.start', logFields(payload, context));
    return true;
  }

  private async markCodeGenerationRunningAndAnnounceStart(
    payload: CodegenCreateJobPayload,
    context: JobHandlerContext
  ): Promise<void> {
    const moved = await this.dependencies.createJobRepository.markCodeGenerationAsRunning({
      codeGenerationId: payload.codeGenerationId,
      workerName: context.workerName,
    });
    if (!moved) {
      // Safe to continue: the turn, not the legacy row, decides whether this job runs.
      logGenerationPipelineEvent(
        'debug',
        'codegen.create.row_not_moved_to_running',
        logFields(payload, context)
      );
    }
    const eventContext = buildEventContext(this.dependencies, payload, context);
    await this.dependencies.eventPublisher.publishLegacyCodegenEventSafely(
      createJobEvents.buildLegacyClaimedEvent(eventContext)
    );
    await this.dependencies.eventPublisher.publishProjectEventSafely(
      createJobEvents.buildTurnStartedEvent(eventContext)
    );
  }

  /** Returns whether the stack has a preview template (and so gets preview jobs). */
  private async startWarmingPreviewSandbox(
    payload: CodegenCreateJobPayload,
    context: JobHandlerContext
  ): Promise<boolean> {
    if (getCodegenPreviewTemplate(payload.techStack) === null) {
      await this.dependencies.createJobRepository.markCodeGenerationSandboxAsUnsupported({
        codeGenerationId: payload.codeGenerationId,
        message: PREVIEW_UNSUPPORTED_MESSAGE,
      });
      await this.dependencies.eventPublisher.publishLegacyCodegenEventSafely(
        createJobEvents.buildLegacySandboxUnsupportedEvent(
          buildEventContext(this.dependencies, payload, context),
          PREVIEW_UNSUPPORTED_MESSAGE
        )
      );
      return false;
    }
    await this.enqueuePreviewJobSafely(payload, context, null);
    return true;
  }

  private async generateAndCommitFullApp(
    payload: CodegenCreateJobPayload,
    context: JobHandlerContext,
    hasPreviewTemplate: boolean
  ): Promise<void> {
    // Step 4a: stream the reply; the revision is built from the final text, not the deltas.
    const result = await this.reply.streamCreateReplyFromModel(payload, context);
    const artifact = this.dependencies.parseArtifact(result.text);
    logGenerationPipelineEvent('info', 'codegen.create.llm.completed', {
      ...logFields(payload, context),
      characters: result.text.length,
      files: artifact.files.length,
    });
    if (artifact.files.length === 0) {
      await this.finalizer.failCreateTurnWithReason(payload, context, {
        reason: 'no_changes',
        message: NO_FILES_MESSAGE,
      });
      return;
    }

    // Step 4b: commit the full app as the first revision of the project.
    const title = artifact.title ?? payload.generatedPlan.title ?? 'Generated app';
    const committed = await this.revisions.commitFullAppAsFirstRevision(
      payload,
      context,
      artifact,
      title
    );

    // Step 4c: finish the turn and the legacy row, then tell everyone.
    const turnXmlKey = await this.revisions.saveTranscriptSafely({
      payload,
      context,
      result,
      artifact,
      committed,
      title,
    });
    await this.finalizer.markTurnAndCodeGenerationCompleted(payload, context, {
      committed,
      title,
      turnXmlKey,
    });
    await this.finalizer.announceCreateJobSuccess(payload, context, { committed, title, artifact });

    // Step 4d: ask the preview manager to show the new revision.
    if (hasPreviewTemplate) {
      await this.enqueuePreviewJobSafely(payload, context, committed.revisionId);
    }
  }

  /** `revisionId` null = the warm job that boots the sandbox before any revision exists. */
  private async enqueuePreviewJobSafely(
    payload: CodegenCreateJobPayload,
    context: JobHandlerContext,
    revisionId: string | null
  ): Promise<void> {
    const job: EnqueueJobInput<PreviewJobPayload> = {
      jobId: buildPreviewEnsureJobId(payload.projectId, revisionId),
      payload: {
        kind: 'preview.ensure',
        projectId: payload.projectId,
        userId: payload.userId,
        revisionId,
        triggeredByTurnId: payload.turnId,
        reason: revisionId === null ? 'warm_for_create' : 'revision_committed',
      },
      deduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
    };
    try {
      await this.dependencies.previewJobQueue.enqueueJob(job);
    } catch (error) {
      // Safe to continue: the next heartbeat or page open ensures the preview again (decisions D7).
      logGenerationPipelineEvent('warn', 'codegen.create.preview_enqueue_failed', {
        ...logFields(payload, context),
        revisionId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
let productionCreateJobProcessor: CreateGenerationJobProcessor | null = null;

/** Production entry point used by the codegen job router; the processor is built on the first job. */
export async function processCreateJob(
  payload: CodegenCreateJobPayload,
  context: JobHandlerContext
): Promise<void> {
  if (productionCreateJobProcessor === null) {
    productionCreateJobProcessor = new CreateGenerationJobProcessor(
      buildProductionCreateJobProcessorDependencies()
    );
  }
  await productionCreateJobProcessor.processCreateJob(payload, context);
}

export { mapCreateJobErrorToTurnFailure } from './create-job-context';
export type { CreateGenerationJobProcessorDependencies } from '@repo/shared-types/code-generation-worker/features/code-generation/create/create-job-processor';
