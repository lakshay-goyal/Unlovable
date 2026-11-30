/**
 * Handles `codegen.repair` jobs (spec 07, R14): the same edit pipeline, but the context starts with
 * the files named in the preview error, the prompt asks for the smallest fix, and the commit is a
 * `repair` revision. Whether another repair may follow is decided by the preview manager (spec 08).
 */
/**
 * Handles `codegen.repair` jobs (spec 07, R14): the same edit pipeline, but the context starts with
 * the files named in the preview error, the prompt asks for the smallest fix, and the commit is a
 * `repair` revision. Whether another repair may follow is decided by the preview manager (spec 08).
 */
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { getCodegenPreviewTemplate } from '@repo/utils/constants/generation/codegen';

import { AUTOMATIC_REPAIR_USER_MESSAGE } from '../turns/repair-turn-message';

import { extractKnownFilePathsFromErrorText } from './context/error-path-extraction';
import { buildProductionEditDependencies } from './edit-job-processor';
import {
  REPAIR_ERROR_TEXT_MAX_CHARACTERS,
  REPAIR_PROMPT_VERSION,
  REPAIR_SYSTEM_PROMPT,
  buildRepairUserMessage,
} from './edit-prompts';
import {
  applyReplyAndCommitTurn,
  finishTurnFromItsEarlierCommitIfAny,
} from './edit-turn-commit-steps';
import {
  assertProjectHeadIsStillTheBaseRevision,
  loadProjectOrFailPermanently,
  markTurnRunningOrSkipReplay,
  nowAsText,
  publishTurnEvent,
  runTurnAndFailItOnKnownErrors,
  streamEditReplyFromModel,
} from './edit-turn-shared-steps';

import type { EditTurnJobProcessorDependencies } from './edit-turn-dependencies';
import type { CodegenRepairJobPayload } from '@repo/shared-types';
import type { EditTurnDescription } from '@repo/shared-types/code-generation-worker/features/edits/edit-turn-shared-steps';
import type { JobHandlerContext } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

const DEFAULT_REPAIR_SUMMARY = 'Fixed the preview error.';

export class RepairTurnJobProcessor {
  constructor(private readonly dependencies: EditTurnJobProcessorDependencies) {}

  async processRepairJob(
    payload: CodegenRepairJobPayload,
    context: JobHandlerContext
  ): Promise<void> {
    const dependencies = this.dependencies;
    const repairTurnRecord = await dependencies.turnRepository.findTurnById(payload.turnId);
    const turn: EditTurnDescription = {
      ...payload,
      kind: 'repair',
      userMessage: repairTurnRecord?.userMessage ?? AUTOMATIC_REPAIR_USER_MESSAGE,
    };

    // Step 1: queued → running, or skip a finished turn (R2).
    const startResult = await markTurnRunningOrSkipReplay(dependencies, turn);
    if (startResult === null) return;

    // Step 2: tell the client the repair started.
    await publishTurnEvent(dependencies, {
      type: 'turn_started',
      projectId: turn.projectId,
      turnId: turn.turnId,
      kind: 'repair',
      createdAt: nowAsText(dependencies),
    });
    logGenerationPipelineEvent('info', 'codegen.repair.start', {
      jobId: context.jobId,
      turnId: turn.turnId,
    });

    // Step 3: repair; known failures fail the turn, anything else is retried by the queue.
    await runTurnAndFailItOnKnownErrors(dependencies, turn, async () => {
      const project = await loadProjectOrFailPermanently(dependencies, turn.projectId);
      // A re-delivered running repair may have committed before the crash (E13).
      if (
        startResult === 'already_running' &&
        (await finishTurnFromItsEarlierCommitIfAny(dependencies, turn, DEFAULT_REPAIR_SUMMARY))
      )
        return;
      assertProjectHeadIsStillTheBaseRevision(project, turn.baseRevisionId);
      await this.repairAndCommit(turn, payload);
    });
  }

  private async repairAndCommit(
    turn: EditTurnDescription,
    payload: CodegenRepairJobPayload
  ): Promise<void> {
    const dependencies = this.dependencies;
    const baseFiles = await dependencies.revisionStore.loadRevisionFiles({
      projectId: turn.projectId,
      revisionId: turn.baseRevisionId,
    });
    const errorTextTail = payload.errorText.slice(-REPAIR_ERROR_TEXT_MAX_CHARACTERS);
    // The whole text: build tools name the failing file first, before a long trace (R14).
    const focusPaths = extractKnownFilePathsFromErrorText({
      errorText: payload.errorText,
      knownPaths: new Set(baseFiles.map((file) => file.path)),
      appDirectory: getCodegenPreviewTemplate(turn.techStack)?.appDir ?? null,
    });
    const context = await dependencies.contextBuilder.buildEditContext({
      projectId: turn.projectId,
      turnId: turn.turnId,
      techStack: turn.techStack,
      userMessage: errorTextTail,
      files: baseFiles,
      focusPaths,
      maxCharacters: dependencies.configuration.editContextMaxCharacters,
    });
    logGenerationPipelineEvent('info', 'codegen.repair.context.built', {
      turnId: turn.turnId,
      editableFiles: context.editableFiles.length,
      usedCharacters: context.usedCharacters,
      repositoryFiles: baseFiles.length,
    });

    const parentTurn = await dependencies.turnRepository.findTurnById(payload.parentTurnId);
    const replyText = await streamEditReplyFromModel(dependencies, turn, {
      purpose: 'repair',
      promptVersion: REPAIR_PROMPT_VERSION,
      systemPrompt: REPAIR_SYSTEM_PROMPT,
      userMessage: buildRepairUserMessage({
        baseRevisionId: turn.baseRevisionId,
        context,
        previousChangeMessage: parentTurn?.userMessage ?? null,
        errorText: payload.errorText,
      }),
    });
    await applyReplyAndCommitTurn(dependencies, {
      turn,
      baseFiles,
      context,
      replyText,
      systemPrompt: REPAIR_SYSTEM_PROMPT,
      promptVersion: REPAIR_PROMPT_VERSION,
      requestForFallbacks: `Fix this preview error:\n${errorTextTail}`,
      defaultSummary: DEFAULT_REPAIR_SUMMARY,
    });
  }
}

export async function processRepairJob(
  payload: CodegenRepairJobPayload,
  context: JobHandlerContext
): Promise<void> {
  await new RepairTurnJobProcessor(buildProductionEditDependencies()).processRepairJob(
    payload,
    context
  );
}
