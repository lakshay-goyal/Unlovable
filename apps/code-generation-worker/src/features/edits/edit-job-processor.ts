/**
 * Handles `codegen.edit` jobs (spec 07, R1–R13): load the base revision, build a small relevant
 * context, ask the model for SEARCH/REPLACE edits, apply them with fallbacks, commit a new revision
 * and ask for a preview. Called by the codegen job router (spec 00).
 */
/**
 * Handles `codegen.edit` jobs (spec 07, R1–R13): load the base revision, build a small relevant
 * context, ask the model for SEARCH/REPLACE edits, apply them with fallbacks, commit a new revision
 * and ask for a preview. Called by the codegen job router (spec 00).
 */
import { RedisStreamJobQueue, systemClock } from '@repo/durable-job-runtime';
import { serializeTurnTranscriptXml, parseEditsXml } from '@repo/generated-artifact-xml';
import { applyFileEditsToFiles, createRevisionStoreFromEnvironment } from '@repo/project-revisions';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { serviceConfiguration } from '@repo/utils/config/code-generation-service';
import { PREVIEW_ENSURE_DEDUPLICATE_SECONDS, PREVIEW_JOBS_STREAM } from '@repo/utils/constants';

import { workerEventPublisher } from '../events/worker-event-publisher';
import { createOpenRouterLlmStreamClient } from '../llm/openrouter/openrouter-llm-stream-client';
import { turnRepository } from '../turns/turn-repository';

import { EditContextBuilder } from './context/edit-context-builder';
import { RepositoryFilesContextProvider } from './context/repository-files-context-provider';
import { EditApplyPipeline } from './edit-apply-pipeline';
import {
  EDIT_PROMPT_VERSION,
  EDIT_SYSTEM_PROMPT,
  buildEditUserMessage,
  buildThreadHistoryText,
} from './edit-prompts';
import {
  applyReplyAndCommitTurn,
  finishTurnFromItsEarlierCommitIfAny,
} from './edit-turn-commit-steps';
import {
  assertProjectHeadIsStillTheBaseRevision,
  loadProjectOrFailPermanently,
  loadThreadHistoryTurns,
  markTurnRunningOrSkipReplay,
  nowAsText,
  publishTurnEvent,
  runTurnAndFailItOnKnownErrors,
  streamEditReplyFromModel,
} from './edit-turn-shared-steps';

import type { EditTurnJobProcessorDependencies } from './edit-turn-dependencies';
import type { CodegenEditJobPayload, PreviewJobPayload } from '@repo/shared-types';
import type { EditTurnDescription } from '@repo/shared-types/code-generation-worker/features/edits/edit-turn-shared-steps';
import type { JobHandlerContext } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

export type { EditTurnJobProcessorDependencies } from './edit-turn-dependencies';

const DEFAULT_EDIT_SUMMARY = 'Applied the requested change.';

export class EditTurnJobProcessor {
  constructor(private readonly dependencies: EditTurnJobProcessorDependencies) {}

  async processEditJob(payload: CodegenEditJobPayload, context: JobHandlerContext): Promise<void> {
    const dependencies = this.dependencies;
    const turn: EditTurnDescription = { ...payload, kind: 'edit' };

    // Step 1: queued → running, or skip a finished turn (R2).
    const startResult = await markTurnRunningOrSkipReplay(dependencies, turn);
    if (startResult === null) return;

    // Step 2: tell the client the turn started.
    await publishTurnEvent(dependencies, {
      type: 'turn_started',
      projectId: turn.projectId,
      turnId: turn.turnId,
      kind: 'edit',
      createdAt: nowAsText(dependencies),
    });
    logGenerationPipelineEvent('info', 'codegen.edit.start', {
      jobId: context.jobId,
      turnId: turn.turnId,
    });

    // Step 3: do the edit; known failures fail the turn, anything else is retried by the queue.
    await runTurnAndFailItOnKnownErrors(dependencies, turn, async () => {
      const project = await loadProjectOrFailPermanently(dependencies, turn.projectId);
      // A re-delivered running turn may have committed before the crash (E13): finish with that
      // revision and make no model call.
      if (
        startResult === 'already_running' &&
        (await finishTurnFromItsEarlierCommitIfAny(dependencies, turn, DEFAULT_EDIT_SUMMARY))
      )
        return;
      assertProjectHeadIsStillTheBaseRevision(project, turn.baseRevisionId);
      await this.editAndCommit(turn);
    });
  }

  private async editAndCommit(turn: EditTurnDescription): Promise<void> {
    const dependencies = this.dependencies;
    const baseFiles = await dependencies.revisionStore.loadRevisionFiles({
      projectId: turn.projectId,
      revisionId: turn.baseRevisionId,
    });
    const history = await loadThreadHistoryTurns(dependencies, {
      threadId: turn.threadId,
      turnId: turn.turnId,
      limit: dependencies.configuration.editThreadHistoryTurns,
    });
    const context = await dependencies.contextBuilder.buildEditContext({
      projectId: turn.projectId,
      turnId: turn.turnId,
      techStack: turn.techStack,
      userMessage: turn.userMessage,
      files: baseFiles,
      focusPaths: [],
      maxCharacters: dependencies.configuration.editContextMaxCharacters,
    });
    logGenerationPipelineEvent('info', 'codegen.edit.context.built', {
      turnId: turn.turnId,
      editableFiles: context.editableFiles.length,
      usedCharacters: context.usedCharacters,
      repositoryFiles: baseFiles.length,
    });

    const replyText = await streamEditReplyFromModel(dependencies, turn, {
      purpose: 'edit',
      promptVersion: EDIT_PROMPT_VERSION,
      systemPrompt: EDIT_SYSTEM_PROMPT,
      userMessage: buildEditUserMessage({
        baseRevisionId: turn.baseRevisionId,
        context,
        historyText: buildThreadHistoryText(history),
        userMessage: turn.userMessage,
      }),
    });
    await applyReplyAndCommitTurn(dependencies, {
      turn,
      baseFiles,
      context,
      replyText,
      systemPrompt: EDIT_SYSTEM_PROMPT,
      promptVersion: EDIT_PROMPT_VERSION,
      requestForFallbacks: turn.userMessage,
      defaultSummary: DEFAULT_EDIT_SUMMARY,
    });
  }
}

let productionDependencies: EditTurnJobProcessorDependencies | null = null;

/** Builds the real collaborators once, on the first edit or repair job. */
export function buildProductionEditDependencies(): EditTurnJobProcessorDependencies {
  if (productionDependencies) return productionDependencies;
  const llmStreamClient = createOpenRouterLlmStreamClient();
  productionDependencies = {
    turnRepository,
    revisionStore: createRevisionStoreFromEnvironment(),
    llmStreamClient,
    previewJobQueue: new RedisStreamJobQueue<PreviewJobPayload>({
      redisUrl: serviceConfiguration.redisUrl,
      streamKey: PREVIEW_JOBS_STREAM,
      defaultDeduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
    }),
    eventPublisher: workerEventPublisher,
    contextBuilder: new EditContextBuilder([new RepositoryFilesContextProvider()]),
    applyPipeline: new EditApplyPipeline({
      applyEdits: applyFileEditsToFiles,
      parseEdits: parseEditsXml,
      llmStreamClient,
      fuzzyMinimumSimilarity: serviceConfiguration.editFuzzyMinimumSimilarity,
      model: serviceConfiguration.editModel,
      fallbackModel: serviceConfiguration.fallbackModel ?? null,
      temperature: serviceConfiguration.codegenTemperature,
    }),
    parseEdits: parseEditsXml,
    serializeTranscript: serializeTurnTranscriptXml,
    configuration: serviceConfiguration,
    clock: systemClock,
  };
  return productionDependencies;
}

export async function processEditJob(
  payload: CodegenEditJobPayload,
  context: JobHandlerContext
): Promise<void> {
  await new EditTurnJobProcessor(buildProductionEditDependencies()).processEditJob(
    payload,
    context
  );
}
