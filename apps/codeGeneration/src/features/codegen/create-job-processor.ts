/**
 * Runs one `codegen.create` job (spec 06 of feature 001-architecture-revamp): stream the model's
 * reply, build the full app (starter + generated files), commit it as revision 1, finish the turn
 * and the legacy `code_generation` row, publish events, and hand sandbox work to the preview
 * manager through `preview.ensure` jobs. Called by the codegen job router for every create job.
 *
 * Order matters: commit revision → mark the `code_generation` row finished → mark the turn finished
 * → publish → enqueue preview. The turn is the replay gate, so it is the last durable write: a crash
 * before it re-delivers the job and the retry redoes the work (the commit is idempotent on the turn,
 * so the first revision wins; row updates are conditional, so re-running them is harmless).
 */
import {
  PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
  buildPreviewEnsureJobId,
} from '@repo/config/constants';
import { getCodegenPreviewTemplate } from '@repo/config/codegen-templates';
import { logPlanProcess } from '@repo/config/plans';

import { PermanentJobFailure } from '@repo/pipeline-runtime';
import { RevisionConflictError } from '@repo/revisions';
import type { CodegenCreateJobPayload, PreviewJobPayload } from '@repo/types';

import type { ServiceConfiguration } from '../../config/service-config';
import type { createWorkerEventPublisher } from '../events/worker-event-publisher';
import { LlmCallFailedError } from '../llm/llm-types';
import type { TurnRepository } from '../turns/turn-repository';
import * as createJobEvents from './create-job-events';
import { buildProductionCreateJobProcessorDependencies } from './create-job-production-wiring';

import {
  CREATE_CONTINUATION_BOUNDARY_TAG,
  CREATE_PROMPT_VERSION,
  buildCreateGenerationMessages,
  selectComponentLibraryForPrompt,
} from './create-prompts';
import type { buildFullAppFilesFromStarterAndGeneratedFiles } from './starter-app-files';
import type {
  IncrementalBoltParserHandlers,
  ParsedBoltArtifact,
  TurnTranscriptXmlInput,
} from '@repo/types/artifact-xml/artifact-xml-types';
import type { CreateJobEventContext } from '@repo/types/codeGeneration/features/codegen/create-job-events';
import type {
  Clock,
  EnqueueJobInput,
  JobHandlerContext,
  JobQueueProducer,
} from '@repo/types/pipeline-runtime/job-queue-types';
import type { CommittedRevision, RevisionStore } from '@repo/types/revisions/revision-types';
import type {
  LlmChatResult,
  LlmStreamClient,
} from '@repo/types/codeGeneration/features/llm/llm-types';
import type { CreateJobRepository } from '@repo/types/codeGeneration/features/codegen/create-job-repository';
import type { TurnFailure } from '@repo/types/codeGeneration/features/codegen/create-job-processor';

export type CreateGenerationJobProcessorDependencies = {
  turnRepository: TurnRepository;
  createJobRepository: CreateJobRepository;
  llmStreamClient: LlmStreamClient;
  revisionStore: RevisionStore;
  previewJobQueue: JobQueueProducer<PreviewJobPayload>;
  eventPublisher: ReturnType<typeof createWorkerEventPublisher>;
  parseArtifact: (xml: string) => ParsedBoltArtifact;
  createIncrementalParser: (handlers: IncrementalBoltParserHandlers) => {
    pushChunk(text: string): Promise<void>;
  };
  serializeTranscript: (input: TurnTranscriptXmlInput) => string;
  buildFullAppFiles: typeof buildFullAppFilesFromStarterAndGeneratedFiles;
  configuration: Pick<
    ServiceConfiguration,
    'codegenModel' | 'fallbackModel' | 'codegenTemperature' | 'codegenComponentLibraryMaxCharacters'
  >;
  clock: Clock;
};

const PREVIEW_UNSUPPORTED_MESSAGE = 'Preview is only available for React and Next.js projects.';
const NO_FILES_MESSAGE = 'The model finished without writing any files.';

/**
 * Turns an error into the reason the turn failed for. `null` means "not a turn failure": the error
 * is rethrown so the queue retries (infrastructure) or dead-letters (`PermanentJobFailure`) the job.
 */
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

function countArtifactActions(artifact: ParsedBoltArtifact): number {
  return artifact.files.length + artifact.shellCommands.length;
}

export class CreateGenerationJobProcessor {
  constructor(private readonly dependencies: CreateGenerationJobProcessorDependencies) {}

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
      await this.failCreateTurnWithReason(payload, context, failure);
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
      logPlanProcess('info', 'codegen.create.replay_skipped', this.logFields(payload, context));
      return false;
    }
    // 'already_running' means a crashed attempt is being retried; the idempotent commit handles it.
    logPlanProcess('info', 'codegen.create.start', this.logFields(payload, context));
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
      logPlanProcess(
        'debug',
        'codegen.create.row_not_moved_to_running',
        this.logFields(payload, context)
      );
    }
    const eventContext = this.buildEventContext(payload, context);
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
          this.buildEventContext(payload, context),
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
    const result = await this.streamCreateReplyFromModel(payload, context);
    const artifact = this.dependencies.parseArtifact(result.text);
    logPlanProcess('info', 'codegen.create.llm.completed', {
      ...this.logFields(payload, context),
      characters: result.text.length,
      files: artifact.files.length,
    });
    if (artifact.files.length === 0) {
      await this.failCreateTurnWithReason(payload, context, {
        reason: 'no_changes',
        message: NO_FILES_MESSAGE,
      });
      return;
    }

    // Step 4b: commit the full app as the first revision of the project.
    const title = artifact.title ?? payload.generatedPlan.title ?? 'Generated app';
    const committed = await this.commitFullAppAsFirstRevision(payload, context, artifact, title);

    // Step 4c: finish the turn and the legacy row, then tell everyone.
    const turnXmlKey = await this.saveTranscriptSafely({
      payload,
      context,
      result,
      artifact,
      committed,
      title,
    });
    await this.markTurnAndCodeGenerationCompleted(payload, context, {
      committed,
      title,
      turnXmlKey,
    });
    await this.announceCreateJobSuccess(payload, context, { committed, title, artifact });

    // Step 4d: ask the preview manager to show the new revision.
    if (hasPreviewTemplate) {
      await this.enqueuePreviewJobSafely(payload, context, committed.revisionId);
    }
  }

  private async streamCreateReplyFromModel(
    payload: CodegenCreateJobPayload,
    context: JobHandlerContext
  ): Promise<LlmChatResult> {
    const { configuration } = this.dependencies;
    let hasPublishedMetadata = false;
    const incrementalParser = this.dependencies.createIncrementalParser({
      onArtifactMetadata: async (metadata) => {
        if (hasPublishedMetadata) return;
        hasPublishedMetadata = true;
        await this.dependencies.eventPublisher.publishLegacyCodegenEventSafely(
          createJobEvents.buildLegacyArtifactMetadataEvent(
            this.buildEventContext(payload, context),
            metadata
          )
        );
      },
    });

    const componentLibrary = selectComponentLibraryForPrompt(
      payload.generatedPlan,
      configuration.codegenComponentLibraryMaxCharacters
    );
    logPlanProcess('info', 'codegen.create.component_library', {
      ...this.logFields(payload, context),
      includedComponents: componentLibrary.included.length,
      omittedComponents: componentLibrary.omittedComponentTypes.length,
      usedCharacters: componentLibrary.usedCharacters,
    });

    const result = await this.dependencies.llmStreamClient.streamChatCompletion(
      {
        purpose: 'create',
        promptVersion: CREATE_PROMPT_VERSION,
        model: configuration.codegenModel,
        fallbackModel: configuration.fallbackModel ?? null,
        messages: buildCreateGenerationMessages(payload, componentLibrary),
        temperature: configuration.codegenTemperature,
        maxOutputTokens: null,
        turnId: payload.turnId,
        codeGenerationId: payload.codeGenerationId,
        continuationBoundaryTag: CREATE_CONTINUATION_BOUNDARY_TAG,
      },
      {
        onTextDelta: async (delta, chunkIndex) => {
          await this.dependencies.eventPublisher.publishLegacyCodegenEventSafely(
            createJobEvents.buildLegacyXmlChunkEvent(this.buildEventContext(payload, context), {
              chunkIndex,
              delta,
            })
          );
          await incrementalParser.pushChunk(delta);
        },
      }
    );
    // The consumer also extends leases on its own timer; this covers a long stream ending.
    await context.extendLease();
    return result;
  }

  private async commitFullAppAsFirstRevision(
    payload: CodegenCreateJobPayload,
    context: JobHandlerContext,
    artifact: ParsedBoltArtifact,
    title: string
  ): Promise<CommittedRevision> {
    const fullApp = await this.dependencies.buildFullAppFiles({
      techStack: payload.techStack,
      generatedFiles: artifact.files,
    });
    await this.publishStarterMergeWarnings(payload, context, fullApp);

    const committed = await this.dependencies.revisionStore.commitRevision({
      projectId: payload.projectId,
      turnId: payload.turnId,
      parentRevisionId: null,
      source: 'create',
      techStack: payload.techStack,
      title,
      files: fullApp.files,
    });
    logPlanProcess('info', 'codegen.create.revision.committed', {
      ...this.logFields(payload, context),
      revisionId: committed.revisionId,
      fileCount: committed.fileCount,
      wasAlreadyCommitted: committed.wasAlreadyCommitted,
    });
    return committed;
  }

  private async publishStarterMergeWarnings(
    payload: CodegenCreateJobPayload,
    context: JobHandlerContext,
    fullApp: { droppedUnsafePaths: string[]; starterFileCount: number }
  ): Promise<void> {
    const eventContext = this.buildEventContext(payload, context);
    for (const droppedPath of fullApp.droppedUnsafePaths) {
      await this.dependencies.eventPublisher.publishLegacyCodegenEventSafely(
        createJobEvents.buildLegacyStageLogWarningEvent(eventContext, {
          stage: 'starter.merge.unsafe_path_dropped',
          message: 'Dropped a generated file with an unsafe path.',
          metadata: { path: droppedPath },
        })
      );
    }
    const hasPreviewTemplate = getCodegenPreviewTemplate(payload.techStack) !== null;
    if (hasPreviewTemplate && fullApp.starterFileCount === 0) {
      await this.dependencies.eventPublisher.publishLegacyCodegenEventSafely(
        createJobEvents.buildLegacyStageLogWarningEvent(eventContext, {
          stage: 'starter.merge.starter_missing',
          message: 'The starter project was not found, so the revision holds only generated files.',
          metadata: { techStack: payload.techStack },
        })
      );
    }
  }

  /** A transcript is nice to have: a failure is logged and the turn completes without it. */
  private async saveTranscriptSafely(input: {
    payload: CodegenCreateJobPayload;
    context: JobHandlerContext;
    result: LlmChatResult;
    artifact: ParsedBoltArtifact;
    committed: CommittedRevision;
    title: string;
  }): Promise<string | null> {
    const { payload } = input;
    try {
      const xml = this.dependencies.serializeTranscript({
        turnId: payload.turnId,
        threadId: payload.threadId,
        kind: 'create',
        baseRevisionId: null,
        resultRevisionId: input.committed.revisionId,
        userMessage: payload.prompt,
        contextFilePaths: [],
        model: input.result.modelUsed,
        promptVersion: CREATE_PROMPT_VERSION,
        rawModelOutput: input.result.text,
        summary: input.title,
        editOutcomes: input.artifact.files.map((file) => ({
          path: file.path,
          status: 'applied' as const,
          detail: 'create',
        })),
      });
      return await this.dependencies.revisionStore.saveTurnTranscriptXml({
        projectId: payload.projectId,
        threadId: payload.threadId,
        turnId: payload.turnId,
        xml,
      });
    } catch (error) {
      logPlanProcess('warn', 'codegen.create.transcript.save_failed', {
        ...this.logFields(payload, input.context),
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  private async markTurnAndCodeGenerationCompleted(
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
      logPlanProcess(
        'warn',
        'codegen.create.turn_no_longer_running',
        this.logFields(payload, context)
      );
    }
  }

  private async announceCreateJobSuccess(
    payload: CodegenCreateJobPayload,
    context: JobHandlerContext,
    success: { committed: CommittedRevision; title: string; artifact: ParsedBoltArtifact }
  ): Promise<void> {
    const eventContext = this.buildEventContext(payload, context);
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

  private async failCreateTurnWithReason(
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
      logPlanProcess(
        'warn',
        'codegen.create.turn_no_longer_running',
        this.logFields(payload, context)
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
    logPlanProcess('warn', 'codegen.create.failed', {
      ...this.logFields(payload, context),
      reason: failure.reason,
    });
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
      logPlanProcess('warn', 'codegen.create.preview_enqueue_failed', {
        ...this.logFields(payload, context),
        revisionId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private buildEventContext(
    payload: CodegenCreateJobPayload,
    context: JobHandlerContext
  ): CreateJobEventContext {
    return {
      payload,
      jobId: context.jobId,
      workerName: context.workerName,
      createdAt: this.dependencies.clock.now().toISOString(),
    };
  }

  private logFields(payload: CodegenCreateJobPayload, context: JobHandlerContext) {
    return {
      jobId: context.jobId,
      projectId: payload.projectId,
      turnId: payload.turnId,
      codeGenerationId: payload.codeGenerationId,
      workerName: context.workerName,
    };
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
