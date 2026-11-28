/**
 * The collaborators the edit and repair processors share (spec 07). Tests pass fakes; production
 * builds them once in `buildProductionEditDependencies` (edit-job-processor.ts).
 */
import type { ParsedEditsResponse, TurnTranscriptXmlInput } from '@repo/artifact-xml';
import type { Clock, JobQueueProducer } from '@repo/pipeline-runtime';
import type { RevisionStore } from '@repo/revisions';
import type { PreviewJobPayload } from '@repo/types';

import type { ServiceConfiguration } from '../../config/service-config';
import type { createWorkerEventPublisher } from '../events/worker-event-publisher';
import type { LlmStreamClient } from '../llm/llm-types';
import type { TurnRepository } from '../turns/turn-repository';
import type { EditContextBuilder } from './context/edit-context-builder';
import type { EditApplyPipeline } from './edit-apply-pipeline';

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
