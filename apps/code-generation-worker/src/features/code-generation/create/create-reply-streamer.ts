import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';

import {
  CREATE_CONTINUATION_BOUNDARY_TAG,
  CREATE_PROMPT_VERSION,
  buildCreateGenerationMessages,
  selectComponentLibraryForPrompt,
} from '../prompts/create-prompts';

import { buildEventContext, logFields } from './create-job-context';
import * as createJobEvents from './create-job-events';

import type { CodegenCreateJobPayload } from '@repo/shared-types';
import type { CreateGenerationJobProcessorDependencies } from '@repo/shared-types/code-generation-worker/features/code-generation/create/create-job-processor';
import type { LlmChatResult } from '@repo/shared-types/code-generation-worker/features/llm/llm-types';
import type { JobHandlerContext } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

export class CreateReplyStreamer {
  constructor(private readonly dependencies: CreateGenerationJobProcessorDependencies) {}

  async streamCreateReplyFromModel(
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
            buildEventContext(this.dependencies, payload, context),
            metadata
          )
        );
      },
    });

    const componentLibrary = selectComponentLibraryForPrompt(
      payload.generatedPlan,
      configuration.codegenComponentLibraryMaxCharacters
    );
    logGenerationPipelineEvent('info', 'codegen.create.component_library', {
      ...logFields(payload, context),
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
            createJobEvents.buildLegacyXmlChunkEvent(
              buildEventContext(this.dependencies, payload, context),
              {
                chunkIndex,
                delta,
              }
            )
          );
          await incrementalParser.pushChunk(delta);
        },
      }
    );
    // The consumer also extends leases on its own timer; this covers a long stream ending.
    await context.extendLease();
    return result;
  }
}
