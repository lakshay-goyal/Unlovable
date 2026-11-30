import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { getCodegenPreviewTemplate } from '@repo/utils/constants/generation/codegen';

import { CREATE_PROMPT_VERSION } from '../prompts/create-prompts';

import { buildEventContext, logFields } from './create-job-context';
import * as createJobEvents from './create-job-events';

import type { CodegenCreateJobPayload } from '@repo/shared-types';
import type { CreateGenerationJobProcessorDependencies } from '@repo/shared-types/code-generation-worker/features/code-generation/create/create-job-processor';
import type { LlmChatResult } from '@repo/shared-types/code-generation-worker/features/llm/llm-types';
import type { JobHandlerContext } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';
import type { ParsedBoltArtifact } from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';
import type { CommittedRevision } from '@repo/shared-types/project-revisions/revision-types';

export class CreateRevisionCommitter {
  constructor(private readonly dependencies: CreateGenerationJobProcessorDependencies) {}

  async commitFullAppAsFirstRevision(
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
    logGenerationPipelineEvent('info', 'codegen.create.revision.committed', {
      ...logFields(payload, context),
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
    const eventContext = buildEventContext(this.dependencies, payload, context);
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
  async saveTranscriptSafely(input: {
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
      logGenerationPipelineEvent('warn', 'codegen.create.transcript.save_failed', {
        ...logFields(payload, input.context),
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }
}
