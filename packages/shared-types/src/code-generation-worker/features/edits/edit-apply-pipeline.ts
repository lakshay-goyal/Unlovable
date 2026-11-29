import type {
  FileEdit,
  ParsedEditsResponse,
} from '../../../generated-artifact-xml/artifact-xml-types';
import type {
  ApplyFileEditsResult,
  FileEditOutcome,
  RevisionFile,
} from '../../../project-revisions/revision-types';
import type { EditApplyStrategy } from '../../../projects';
import type { LlmStreamClient } from '../llm/llm-types';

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

export type FailedOutcome = Extract<FileEditOutcome, { status: 'failed' }>;

export type PipelineRun = {
  input: ApplyEditsWithFallbacksInput;
  workingFiles: RevisionFile[];
  fileResults: FileApplyResult[];
  fallbackCallsMade: number;
};

export type FallbackAttempt = { isApplied: true } | { isApplied: false; reason: string };

export interface EditApplyPipelineContract {
  applyEditsWithFallbacks(input: ApplyEditsWithFallbacksInput): Promise<EditApplyPipelineResult>;
}
