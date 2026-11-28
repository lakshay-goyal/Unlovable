/**
 * The collaborators the edit and repair processors share (spec 07). Tests pass fakes; production
 * builds them once in `buildProductionEditDependencies` (edit-job-processor.ts).
 */

import type { PreviewJobPayload } from '@repo/types';

import type { ServiceConfiguration } from '../../config/service-config';
import type { createWorkerEventPublisher } from '../events/worker-event-publisher';

import type { TurnRepository } from '../turns/turn-repository';
import type { EditContextBuilder } from './context/edit-context-builder';
import type { EditApplyPipeline } from './edit-apply-pipeline';
import type {
  ParsedEditsResponse,
  TurnTranscriptXmlInput,
} from '@repo/types/artifact-xml/artifact-xml-types';
import type { Clock, JobQueueProducer } from '@repo/types/pipeline-runtime/job-queue-types';
import type { RevisionStore } from '@repo/types/revisions/revision-types';
import type { LlmStreamClient } from '@repo/types/codeGeneration/features/llm/llm-types';

export type EditTurnJobProcessorDependencies = {
  turnRepository: TurnRepository;
  revisionStore: RevisionStore;
  llmStreamClient: LlmStreamClient;
  previewJobQueue: JobQueueProducer<PreviewJobPayload>;
  eventPublisher: ReturnType<typeof createWorkerEventPublisher>;
  contextBuilder: EditContextBuilder;
  applyPipeline: EditApplyPipeline;
  parseEdits: (xml: string) => ParsedEditsResponse;
  serializeTranscript: (input: TurnTranscriptXmlInput) => string;
  configuration: Pick<
    ServiceConfiguration,
    | 'editModel'
    | 'fallbackModel'
    | 'codegenTemperature'
    | 'editContextMaxCharacters'
    | 'editThreadHistoryTurns'
  >;
  clock: Clock;
};
