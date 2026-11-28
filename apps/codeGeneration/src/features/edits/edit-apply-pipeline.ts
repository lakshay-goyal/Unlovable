/**
 * Applies the model's SEARCH/REPLACE edits with a bounded fallback ladder per failed file:
 * exact/whitespace/fuzzy (the matcher) → one self-correct call → one file-rewrite call → failed
 * (spec 07, R9/R10). Used by the edit and repair processors; it never commits anything itself.
 */
import type { FileEdit, ParsedEditsResponse } from '@repo/artifact-xml';
import type { ApplyFileEditsResult, FileEditOutcome, RevisionFile } from '@repo/revisions';
import type { EditApplyStrategy } from '@repo/types';

import type { LlmCallPurpose, LlmStreamClient } from '../llm/llm-types';
import {
  FILE_REWRITE_PROMPT_VERSION,
  SELF_CORRECT_PROMPT_VERSION,
  buildFileRewriteUserMessage,
  buildSelfCorrectUserMessage,
} from './edit-prompts';

export const MAXIMUM_FILES_WITH_FALLBACK_CALLS = 5;
/** Used when the caller passes no temperature: a fallback is a copy-exactly task. */
export const DEFAULT_FALLBACK_CALL_TEMPERATURE = 0;

export type FileApplyResult =
  | { path: string; status: 'applied'; strategy: EditApplyStrategy; changed: boolean }
  | { path: string; status: 'failed'; reason: string };
export type EditApplyPipelineResult = {
  files: RevisionFile[];
  fileResults: FileApplyResult[];
  fallbackCallsMade: number;
};
export type EditApplyPipelineDependencies = {
  applyEdits: (input: {
    baseFiles: RevisionFile[];
    edits: FileEdit[];
    fuzzyMinimumSimilarity: number;
  }) => ApplyFileEditsResult;
  parseEdits: (xml: string) => ParsedEditsResponse;
  llmStreamClient: LlmStreamClient;
  fuzzyMinimumSimilarity: number;
  model: string;
  fallbackModel: string | null;
  /** serviceConfiguration.codegenTemperature in production. */
  temperature?: number;
};
export type EditPipelineStageLog = { stage: string; level: 'info' | 'warn'; message: string };
export type ApplyEditsWithFallbacksInput = {
  baseFiles: RevisionFile[];
  edits: FileEdit[];
  baseRevisionId: string;
  userMessage: string;
  turnId: string;
  systemPrompt: string;
  /** The processor passes this to turn fallback steps into project `stage_log` events. */
  publishStageLog?: (log: EditPipelineStageLog) => Promise<void>;
};

type FailedOutcome = Extract<FileEditOutcome, { status: 'failed' }>;
type PipelineRun = {
  input: ApplyEditsWithFallbacksInput;
  workingFiles: RevisionFile[];
  fileResults: FileApplyResult[];
  fallbackCallsMade: number;
};
type FallbackAttempt = { isApplied: true } | { isApplied: false; reason: string };

const REASONS_NEEDING_MODEL_FALLBACK = new Set(['search_not_found', 'search_ambiguous']);

function toPipelineStrategy(
  outcome: Extract<FileEditOutcome, { status: 'applied' }>
): EditApplyStrategy {
  if (outcome.strategy === 'rewrite') return 'file_rewrite';
  return outcome.strategy;
}

/** All edits the model wrote for one path, as one edit (patches are merged so no block is lost). */
function findFailedEditForPath(edits: FileEdit[], path: string): FileEdit {
  const editsForPath = edits.filter((edit) => edit.path === path);
  const blocks = [];
  for (const edit of editsForPath) {
    if (edit.operation !== 'patch') return editsForPath[editsForPath.length - 1] ?? edit;
    blocks.push(...edit.blocks);
  }
  return { operation: 'patch', path, blocks };
}

/** Higher is weaker; a path's strategy is its weakest edit's (ties: the later edit). */
const STRATEGY_WEAKNESS: Partial<Record<EditApplyStrategy, number>> = { whitespace: 1, fuzzy: 2 };

/**
 * Spec 04 gives one outcome per edit, in edit order; the pipeline works per path. A path failed if
 * any of its edits failed (the first failure is kept), otherwise it applied with its weakest strategy.
 */
function collapseOutcomesByPath(outcomes: FileEditOutcome[]): {
  appliedStrategyByPath: Map<string, EditApplyStrategy>;
  failedOutcomes: FailedOutcome[];
} {
  const outcomesByPath = new Map<string, FileEditOutcome[]>();
  for (const outcome of outcomes) {
    outcomesByPath.set(outcome.path, [...(outcomesByPath.get(outcome.path) ?? []), outcome]);
  }
  const appliedStrategyByPath = new Map<string, EditApplyStrategy>();
  const failedOutcomes: FailedOutcome[] = [];
  for (const [path, pathOutcomes] of outcomesByPath) {
    const firstFailure = pathOutcomes.find(
      (outcome): outcome is FailedOutcome => outcome.status === 'failed'
    );
    if (firstFailure) {
      failedOutcomes.push(firstFailure);
      continue;
    }
    let weakest: EditApplyStrategy = 'exact';
    for (const outcome of pathOutcomes) {
      if (outcome.status !== 'applied') continue;
      const strategy = toPipelineStrategy(outcome);
      if ((STRATEGY_WEAKNESS[strategy] ?? 0) >= (STRATEGY_WEAKNESS[weakest] ?? 0))
        weakest = strategy;
    }
    appliedStrategyByPath.set(path, weakest);
  }
  return { appliedStrategyByPath, failedOutcomes };
}

/** Puts a failed path back to its base content, undoing the edits of that path that did apply. */
function restorePathToBaseContent(
  files: RevisionFile[],
  baseFiles: RevisionFile[],
  path: string
): RevisionFile[] {
  const baseContent = findContent(baseFiles, path);
  if (findContent(files, path) === baseContent) return files;
  const otherFiles = files.filter((file) => file.path !== path);
  const restored =
    baseContent === null ? otherFiles : [...otherFiles, { path, content: baseContent }];
  return restored.sort((left, right) =>
    left.path < right.path ? -1 : left.path > right.path ? 1 : 0
  );
}

function needsModelFallback(outcome: FailedOutcome, edit: FileEdit): boolean {
  if (REASONS_NEEDING_MODEL_FALLBACK.has(outcome.reason)) return true;
  return outcome.reason === 'file_missing' && edit.operation === 'patch';
}

function findContent(files: RevisionFile[], path: string): string | null {
  return files.find((file) => file.path === path)?.content ?? null;
}

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class EditApplyPipeline {
  constructor(private readonly dependencies: EditApplyPipelineDependencies) {}

  async applyEditsWithFallbacks(
    input: ApplyEditsWithFallbacksInput
  ): Promise<EditApplyPipelineResult> {
    // Step 1: one pass through the matcher, then one result per path. A failed path goes back to
    // its base content, so its fallbacks see one consistent file and all of its edits again.
    const firstResult = this.applyEdits(input.baseFiles, input.edits);
    const { appliedStrategyByPath, failedOutcomes } = collapseOutcomesByPath(firstResult.outcomes);
    const run: PipelineRun = {
      input,
      workingFiles: firstResult.files,
      fileResults: [],
      fallbackCallsMade: 0,
    };
    for (const [path, strategy] of appliedStrategyByPath) this.recordApplied(run, path, strategy);
    for (const outcome of failedOutcomes) {
      run.workingFiles = restorePathToBaseContent(run.workingFiles, input.baseFiles, outcome.path);
    }

    // Step 2: too many files needing the model → fail them all without any call (R10).
    failedOutcomes.sort((left, right) => (left.path < right.path ? -1 : 1));
    const filesNeedingModel = failedOutcomes.filter((outcome) =>
      needsModelFallback(outcome, findFailedEditForPath(input.edits, outcome.path))
    );
    const isOverFallbackCap = filesNeedingModel.length > MAXIMUM_FILES_WITH_FALLBACK_CALLS;

    // Step 3: one failed file at a time, in path order.
    for (const outcome of failedOutcomes) {
      if (isOverFallbackCap && filesNeedingModel.includes(outcome)) {
        run.fileResults.push({ path: outcome.path, status: 'failed', reason: outcome.reason });
        continue;
      }
      await this.recoverFailedFile(run, outcome);
    }

    // Step 4: `changed` compares the final content with the base content.
    return {
      files: run.workingFiles,
      fileResults: this.markWhichFilesChanged(run),
      fallbackCallsMade: run.fallbackCallsMade,
    };
  }

  private async recoverFailedFile(run: PipelineRun, outcome: FailedOutcome): Promise<void> {
    const path = outcome.path;
    const failedEdit = findFailedEditForPath(run.input.edits, path);
    if (outcome.reason === 'invalid_path') {
      run.fileResults.push({ path, status: 'failed', reason: outcome.reason });
      return;
    }
    const editsForPath = run.input.edits.filter((edit) => edit.path === path);
    if (
      outcome.reason === 'file_already_exists' &&
      editsForPath.some((edit) => edit.operation === 'create')
    ) {
      this.applyRewriteWithoutModel(run, path, editsForPath);
      return;
    }
    if (outcome.reason === 'file_missing' && failedEdit.operation === 'delete') {
      this.recordApplied(run, path, 'delete');
      await run.input.publishStageLog?.({
        stage: 'edits.delete.already_missing',
        level: 'info',
        message: `${path} was already missing, so there was nothing to delete.`,
      });
      return;
    }
    if (!needsModelFallback(outcome, failedEdit)) {
      run.fileResults.push({ path, status: 'failed', reason: outcome.reason });
      return;
    }
    await this.runModelFallbacks(run, outcome, failedEdit);
  }

  /** Step 3a then 3b: self-correct (skipped for a missing file), then a full-file rewrite. */
  private async runModelFallbacks(
    run: PipelineRun,
    outcome: FailedOutcome,
    failedEdit: FileEdit
  ): Promise<void> {
    const path = outcome.path;
    if (outcome.reason !== 'file_missing') {
      const selfCorrect = await this.trySelfCorrect(run, failedEdit, outcome.reason);
      if (selfCorrect.isApplied) {
        this.recordApplied(run, path, 'self_correct');
        return;
      }
    }
    const rewrite = await this.tryFileRewrite(run, failedEdit);
    if (rewrite.isApplied) {
      this.recordApplied(run, path, 'file_rewrite');
      return;
    }
    run.fileResults.push({ path, status: 'failed', reason: rewrite.reason });
  }

  private async trySelfCorrect(
    run: PipelineRun,
    failedEdit: FileEdit,
    failureReason: string
  ): Promise<FallbackAttempt> {
    const path = failedEdit.path;
    const userMessage = buildSelfCorrectUserMessage({
      baseRevisionId: run.input.baseRevisionId,
      filePath: path,
      currentContent: findContent(run.workingFiles, path) ?? '',
      failedEdit,
      failureReason,
    });
    const reply = await this.askModelForFallback(run, 'edit_self_correct', userMessage, path);
    if (!reply.isAnswered) return { isApplied: false, reason: reply.reason };
    const editsForPath = this.dependencies
      .parseEdits(reply.text)
      .edits.filter((edit) => edit.path === path);
    if (editsForPath.length === 0) return { isApplied: false, reason: failureReason };
    return this.retryEditsForPath(run, path, editsForPath);
  }

  private async tryFileRewrite(run: PipelineRun, failedEdit: FileEdit): Promise<FallbackAttempt> {
    const path = failedEdit.path;
    const userMessage = buildFileRewriteUserMessage({
      baseRevisionId: run.input.baseRevisionId,
      filePath: path,
      currentContent: findContent(run.workingFiles, path),
      failedEdit,
      userMessage: run.input.userMessage,
    });
    const reply = await this.askModelForFallback(run, 'edit_file_rewrite', userMessage, path);
    if (!reply.isAnswered) return { isApplied: false, reason: reply.reason };
    const rewriteEdit = this.dependencies
      .parseEdits(reply.text)
      .edits.find(
        (edit) =>
          edit.path === path && (edit.operation === 'rewrite' || edit.operation === 'create')
      );
    if (!rewriteEdit || rewriteEdit.operation === 'patch' || rewriteEdit.operation === 'delete') {
      return { isApplied: false, reason: 'the file-rewrite reply held no complete file' };
    }
    // A 'create' for a missing file is accepted too; as a rewrite it applies either way.
    return this.retryEditsForPath(run, path, [
      { operation: 'rewrite', path, content: rewriteEdit.content },
    ]);
  }

  /** Applies the edits for one path; it counts only when every one of them applied (per-file atomic). */
  private retryEditsForPath(run: PipelineRun, path: string, edits: FileEdit[]): FallbackAttempt {
    const retry = this.applyEdits(run.workingFiles, edits);
    const outcomes = retry.outcomes.filter((candidate) => candidate.path === path);
    const failure = outcomes.find((candidate) => candidate.status === 'failed');
    if (failure?.status === 'failed') return { isApplied: false, reason: failure.reason };
    if (outcomes.length === 0) return { isApplied: false, reason: 'no edit applied' };
    run.workingFiles = retry.files;
    return { isApplied: true };
  }

  private async askModelForFallback(
    run: PipelineRun,
    purpose: Extract<LlmCallPurpose, 'edit_self_correct' | 'edit_file_rewrite'>,
    userMessage: string,
    path: string
  ): Promise<{ isAnswered: true; text: string } | { isAnswered: false; reason: string }> {
    const isSelfCorrect = purpose === 'edit_self_correct';
    await run.input.publishStageLog?.({
      stage: isSelfCorrect ? 'edits.fallback.self_correct' : 'edits.fallback.file_rewrite',
      level: 'info',
      message: `Retrying the edit for ${path}.`,
    });
    run.fallbackCallsMade += 1;
    try {
      // No delta handler: fallback calls publish no llm_delta (R7 covers the main call only).
      const result = await this.dependencies.llmStreamClient.streamChatCompletion({
        purpose,
        promptVersion: isSelfCorrect ? SELF_CORRECT_PROMPT_VERSION : FILE_REWRITE_PROMPT_VERSION,
        model: this.dependencies.model,
        fallbackModel: this.dependencies.fallbackModel,
        messages: [
          { role: 'system', content: run.input.systemPrompt },
          { role: 'user', content: userMessage },
        ],
        temperature: this.dependencies.temperature ?? DEFAULT_FALLBACK_CALL_TEMPERATURE,
        maxOutputTokens: null,
        turnId: run.input.turnId,
        codeGenerationId: null,
        continuationBoundaryTag: null,
      });
      return { isAnswered: true, text: result.text };
    } catch (error) {
      // One flaky fallback becomes this file's failure; the turn then fails with edit_apply_failed.
      return { isAnswered: false, reason: `fallback model call failed: ${errorMessageOf(error)}` };
    }
  }

  /** A `create` of a file that exists becomes a `rewrite`; the path's other edits run after it. */
  private applyRewriteWithoutModel(run: PipelineRun, path: string, editsForPath: FileEdit[]): void {
    const editsWithCreateAsRewrite = editsForPath.map(
      (edit): FileEdit =>
        edit.operation === 'create' ? { operation: 'rewrite', path, content: edit.content } : edit
    );
    const attempt = this.retryEditsForPath(run, path, editsWithCreateAsRewrite);
    if (attempt.isApplied) {
      this.recordApplied(run, path, 'file_rewrite');
      return;
    }
    run.fileResults.push({ path, status: 'failed', reason: attempt.reason });
  }

  private applyEdits(baseFiles: RevisionFile[], edits: FileEdit[]): ApplyFileEditsResult {
    return this.dependencies.applyEdits({
      baseFiles,
      edits,
      fuzzyMinimumSimilarity: this.dependencies.fuzzyMinimumSimilarity,
    });
  }

  private recordApplied(run: PipelineRun, path: string, strategy: EditApplyStrategy): void {
    run.fileResults.push({ path, status: 'applied', strategy, changed: false });
  }

  private markWhichFilesChanged(run: PipelineRun): FileApplyResult[] {
    const results: FileApplyResult[] = [];
    for (const fileResult of run.fileResults) {
      if (fileResult.status === 'failed') {
        results.push(fileResult);
        continue;
      }
      const changed =
        findContent(run.input.baseFiles, fileResult.path) !==
        findContent(run.workingFiles, fileResult.path);
      results.push({ ...fileResult, changed });
    }
    return results;
  }
}
