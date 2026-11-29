import type {
  ParsedEditsResponse,
  TurnTranscriptXmlInput,
} from '../../../artifact-xml/artifact-xml-types';
import type { WorkerEventPublisher } from '../../../events/event-publisher';
import type { PreviewJobPayload } from '../../../index';
import type { Clock, JobQueueProducer } from '../../../pipeline-runtime/job-queue-types';
import type { RevisionStore } from '../../../revisions/revision-types';
import type { ServiceConfiguration } from '../../config/service-config';
import type { LlmStreamClient } from '../llm/llm-types';
import type { TurnRepository } from '../turns/turn-repository';
import type { EditContextBuilderContract as EditContextBuilder } from './context/edit-context-builder';
import type { EditApplyPipelineContract as EditApplyPipeline } from './edit-apply-pipeline';

export type EditTurnJobProcessorDependencies = {
  turnRepository: TurnRepository;
  revisionStore: RevisionStore;
  llmStreamClient: LlmStreamClient;
  previewJobQueue: JobQueueProducer<PreviewJobPayload>;
  eventPublisher: WorkerEventPublisher;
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
