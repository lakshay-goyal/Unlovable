/**
 * The second half of an edit or repair turn (spec 07): parse the reply, apply the edits with
 * fallbacks, commit one revision, save the transcript, complete the turn and ask for a preview.
 * A turn is atomic: every proposed file applies and one revision is committed, or nothing is.
 */
/**
 * The second half of an edit or repair turn (spec 07): parse the reply, apply the edits with
 * fallbacks, commit one revision, save the transcript, complete the turn and ask for a preview.
 * A turn is atomic: every proposed file applies and one revision is committed, or nothing is.
 */
import { EmptyRevisionError, RevisionConflictError } from '@repo/project-revisions';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { PREVIEW_ENSURE_DEDUPLICATE_SECONDS, buildPreviewEnsureJobId } from '@repo/utils/constants';

import {
  EDITS_CHANGED_NOTHING_MESSAGE,
  EditApplyFailedError,
  NO_CHANGE_PROPOSED_MESSAGE,
  NoChangesProposedError,
  listChangedPathsBetweenFileSets,
  logStageFor,
  nowAsText,
  publishTurnEvent,
} from './edit-turn-shared-steps';

import type { EditTurnJobProcessorDependencies } from './edit-turn-dependencies';
import type { EditApplyPipelineResult } from '@repo/shared-types/code-generation-worker/features/edits/edit-apply-pipeline';
import type { FinishEditTurnInput } from '@repo/shared-types/code-generation-worker/features/edits/edit-turn-commit-steps';
import type { EditTurnDescription } from '@repo/shared-types/code-generation-worker/features/edits/edit-turn-shared-steps';
import type { ParsedEditsResponse } from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';
import type { CommittedRevision } from '@repo/shared-types/project-revisions/revision-types';

/** Parses the reply; parser problems become `stage_log` warnings; no edit at all fails the turn (R8). */
async function parseReplyOrFail(
  dependencies: EditTurnJobProcessorDependencies,
  input: FinishEditTurnInput
): Promise<ParsedEditsResponse> {
  const parsed = dependencies.parseEdits(input.replyText);
  for (const problem of parsed.problems) {
    await publishTurnEvent(dependencies, {
      type: 'stage_log',
      projectId: input.turn.projectId,
      turnId: input.turn.turnId,
      stage: 'edits.parse.problem',
      level: 'warn',
      message: problem,
      createdAt: nowAsText(dependencies),
    });
  }
  if (parsed.edits.length === 0) throw new NoChangesProposedError(NO_CHANGE_PROPOSED_MESSAGE);
  return parsed;
}

/** Applies with fallbacks; any failed file fails the whole turn (R10), unchanged files fail it too (R12). */
async function applyEditsOrFailTheTurn(
  dependencies: EditTurnJobProcessorDependencies,
  input: FinishEditTurnInput,
  parsed: ParsedEditsResponse
): Promise<EditApplyPipelineResult> {
  const { turn } = input;
  const applied = await dependencies.applyPipeline.applyEditsWithFallbacks({
    baseFiles: input.baseFiles,
    edits: parsed.edits,
    baseRevisionId: turn.baseRevisionId,
    userMessage: input.requestForFallbacks,
    turnId: turn.turnId,
    systemPrompt: input.systemPrompt,
    publishStageLog: async (log) => {
      await publishTurnEvent(dependencies, {
        type: 'stage_log',
        projectId: turn.projectId,
        turnId: turn.turnId,
        ...log,
        createdAt: nowAsText(dependencies),
      });
    },
  });

  const failedPaths: string[] = [];
  for (const fileResult of applied.fileResults) {
    if (fileResult.status !== 'failed') continue;
    failedPaths.push(fileResult.path);
    await publishTurnEvent(dependencies, {
      type: 'edit_failed',
      projectId: turn.projectId,
      turnId: turn.turnId,
      path: fileResult.path,
      reason: fileResult.reason,
      createdAt: nowAsText(dependencies),
    });
  }
  if (failedPaths.length > 0) {
    throw new EditApplyFailedError(`These files could not be changed: ${failedPaths.join(', ')}.`);
  }
  if (listChangedPathsBetweenFileSets(input.baseFiles, applied.files).length === 0) {
    throw new NoChangesProposedError(EDITS_CHANGED_NOTHING_MESSAGE);
  }
  logGenerationPipelineEvent('info', logStageFor(turn, 'applied'), {
    turnId: turn.turnId,
    changedFiles: applied.fileResults.filter(
      (result) => result.status === 'applied' && result.changed
    ).length,
    fallbackCallsMade: applied.fallbackCallsMade,
  });
  return applied;
}

async function publishEditAppliedEvents(
  dependencies: EditTurnJobProcessorDependencies,
  turn: EditTurnDescription,
  applied: EditApplyPipelineResult
): Promise<void> {
  for (const fileResult of applied.fileResults) {
    if (fileResult.status !== 'applied' || !fileResult.changed) continue;
    await publishTurnEvent(dependencies, {
      type: 'edit_applied',
      projectId: turn.projectId,
      turnId: turn.turnId,
      path: fileResult.path,
      strategy: fileResult.strategy,
      createdAt: nowAsText(dependencies),
    });
  }
}

/** R13: the transcript is a record for later turns; failing to save it never fails this one. */
async function saveTurnTranscriptSafely(
  dependencies: EditTurnJobProcessorDependencies,
  input: FinishEditTurnInput,
  details: { committed: CommittedRevision; summary: string; applied: EditApplyPipelineResult }
): Promise<string | null> {
  const { turn } = input;
  try {
    const xml = dependencies.serializeTranscript({
      turnId: turn.turnId,
      threadId: turn.threadId,
      kind: turn.kind,
      baseRevisionId: turn.baseRevisionId,
      resultRevisionId: details.committed.revisionId,
      userMessage: turn.userMessage,
      contextFilePaths: input.context.contextFilePaths,
      model: dependencies.configuration.editModel,
      promptVersion: input.promptVersion,
      rawModelOutput: input.replyText,
      summary: details.summary,
      editOutcomes: details.applied.fileResults.map((result) => ({
        path: result.path,
        status: result.status,
        detail: result.status === 'applied' ? result.strategy : result.reason,
      })),
    });
    return await dependencies.revisionStore.saveTurnTranscriptXml({
      projectId: turn.projectId,
      threadId: turn.threadId,
      turnId: turn.turnId,
      xml,
    });
  } catch (error) {
    logGenerationPipelineEvent('warn', logStageFor(turn, 'transcript.save_failed'), {
      turnId: turn.turnId,
      errorName: error instanceof Error ? error.name : typeof error,
    });
    return null;
  }
}

/** R13/R16: ask the preview manager to show the new HEAD; a failed enqueue is logged, not fatal. */
async function enqueuePreviewForNewRevisionSafely(
  dependencies: EditTurnJobProcessorDependencies,
  turn: EditTurnDescription,
  revisionId: string
): Promise<void> {
  try {
    await dependencies.previewJobQueue.enqueueJob({
      jobId: buildPreviewEnsureJobId(turn.projectId, revisionId),
      deduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
      payload: {
        kind: 'preview.ensure',
        projectId: turn.projectId,
        userId: turn.userId,
        revisionId,
        triggeredByTurnId: turn.turnId,
        reason: 'revision_committed',
      },
    });
  } catch (error) {
    // Safe: the user can still open the project, which ensures a preview of HEAD (decisions D7).
    logGenerationPipelineEvent('warn', logStageFor(turn, 'preview_enqueue_failed'), {
      turnId: turn.turnId,
      revisionId,
      errorName: error instanceof Error ? error.name : typeof error,
    });
  }
}

/** Commits the edited files as one new revision and announces it (R1, R11, R13). */
async function commitRevisionAndAnnounce(
  dependencies: EditTurnJobProcessorDependencies,
  input: FinishEditTurnInput,
  details: { parsed: ParsedEditsResponse; applied: EditApplyPipelineResult }
): Promise<void> {
  const { turn } = input;
  await publishEditAppliedEvents(dependencies, turn, details.applied);
  const committed = await dependencies.revisionStore.commitRevision({
    projectId: turn.projectId,
    turnId: turn.turnId,
    parentRevisionId: turn.baseRevisionId,
    source: turn.kind,
    techStack: turn.techStack,
    title: details.parsed.summary ?? turn.userMessage.slice(0, 80),
    files: details.applied.files,
  });
  logGenerationPipelineEvent('info', logStageFor(turn, 'committed'), {
    turnId: turn.turnId,
    revisionId: committed.revisionId,
    wasAlreadyCommitted: committed.wasAlreadyCommitted,
  });

  const summary = details.parsed.summary ?? input.defaultSummary;
  const turnXmlKey = await saveTurnTranscriptSafely(dependencies, input, {
    committed,
    summary,
    applied: details.applied,
  });
  await completeTurnAndAnnounce(dependencies, turn, { committed, summary, turnXmlKey });
}

/** Marks the turn completed with its revision, tells the client and asks for a preview (R13). */
async function completeTurnAndAnnounce(
  dependencies: EditTurnJobProcessorDependencies,
  turn: EditTurnDescription,
  details: { committed: CommittedRevision; summary: string; turnXmlKey: string | null }
): Promise<void> {
  const { committed, summary } = details;
  const moved = await dependencies.turnRepository.markTurnAsCompleted({
    turnId: turn.turnId,
    resultRevisionId: committed.revisionId,
    assistantSummary: summary,
    turnXmlKey: details.turnXmlKey,
  });
  // The revision is committed and HEAD moved either way, so revision_committed and the preview
  // request always go out. turn_completed only when this attempt moved the turn: otherwise the
  // reaper failed it (and said so) or another attempt already completed and announced it.
  await publishTurnEvent(dependencies, {
    type: 'revision_committed',
    projectId: turn.projectId,
    turnId: turn.turnId,
    revisionId: committed.revisionId,
    revisionNumber: committed.revisionNumber,
    source: turn.kind,
    fileCount: committed.fileCount,
    changedPaths: committed.changedPaths,
    createdAt: nowAsText(dependencies),
  });
  if (moved) {
    await publishTurnEvent(dependencies, {
      type: 'turn_completed',
      projectId: turn.projectId,
      turnId: turn.turnId,
      revisionId: committed.revisionId,
      summary,
      createdAt: nowAsText(dependencies),
    });
  } else {
    logGenerationPipelineEvent('warn', logStageFor(turn, 'turn_no_longer_running'), {
      turnId: turn.turnId,
      revisionId: committed.revisionId,
    });
  }
  await enqueuePreviewForNewRevisionSafely(dependencies, turn, committed.revisionId);
}

/**
 * E13: the revision this turn committed before a crash, or null. Spec 03 R2 makes `commitRevision`
 * return a turn's existing revision without writing anything. With no earlier commit, the base files
 * on top of the base revision change nothing, so the store throws `EmptyRevisionError` (or
 * `RevisionConflictError` when HEAD moved) before it writes. Either way this call is a read.
 */
async function findRevisionAlreadyCommittedByTurn(
  dependencies: EditTurnJobProcessorDependencies,
  turn: EditTurnDescription
): Promise<CommittedRevision | null> {
  const baseFiles = await dependencies.revisionStore.loadRevisionFiles({
    projectId: turn.projectId,
    revisionId: turn.baseRevisionId,
  });
  try {
    return await dependencies.revisionStore.commitRevision({
      projectId: turn.projectId,
      turnId: turn.turnId,
      parentRevisionId: turn.baseRevisionId,
      source: turn.kind,
      techStack: turn.techStack,
      title: turn.userMessage.slice(0, 80),
      files: baseFiles,
    });
  } catch (error) {
    if (error instanceof EmptyRevisionError || error instanceof RevisionConflictError) return null;
    throw error;
  }
}

/**
 * A re-delivered `running` turn (E13): when its first attempt already committed, complete the turn
 * with that revision and make no model call. Returns false when there is nothing to finish, so the
 * caller runs the HEAD check and the normal path. The first reply is gone, so the summary is the
 * default one and no transcript is written (decisions: Spec 07 · review).
 */
export async function finishTurnFromItsEarlierCommitIfAny(
  dependencies: EditTurnJobProcessorDependencies,
  turn: EditTurnDescription,
  defaultSummary: string
): Promise<boolean> {
  const committed = await findRevisionAlreadyCommittedByTurn(dependencies, turn);
  if (committed === null) return false;
  logGenerationPipelineEvent('info', logStageFor(turn, 'recovered_commit'), {
    turnId: turn.turnId,
    revisionId: committed.revisionId,
  });
  await completeTurnAndAnnounce(dependencies, turn, {
    committed,
    summary: defaultSummary,
    turnXmlKey: null,
  });
  return true;
}

/** Everything after the main model call, shared by the edit and repair processors. */
export async function applyReplyAndCommitTurn(
  dependencies: EditTurnJobProcessorDependencies,
  input: FinishEditTurnInput
): Promise<void> {
  const parsed = await parseReplyOrFail(dependencies, input);
  const applied = await applyEditsOrFailTheTurn(dependencies, input, parsed);
  await commitRevisionAndAnnounce(dependencies, input, { parsed, applied });
}
