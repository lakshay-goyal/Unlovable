import type { CreateJobRepository } from './create-job-repository';
import type { BuildFullAppFiles } from './starter-app-files';
import type {
  Clock,
  JobQueueProducer,
} from '../../../../durable-job-runtime/queue/job-queue-types';
import type { WorkerEventPublisher } from '../../../../events/event-publisher';
import type {
  IncrementalBoltParserHandlers,
  ParsedBoltArtifact,
  TurnTranscriptXmlInput,
} from '../../../../generated-artifact-xml/artifact-xml-types';
import type { PreviewJobPayload } from '../../../../index';
import type { RevisionStore } from '../../../../project-revisions/revision-types';
import type { TurnFailureReason } from '../../../../projects';
import type { ServiceConfiguration } from '../../../config/service-config';
import type { LlmStreamClient } from '../../llm/llm-types';
import type { TurnRepository } from '../../turns/turn-repository';

export type TurnFailure = { reason: TurnFailureReason; message: string };

export type CreateGenerationJobProcessorDependencies = {
  turnRepository: TurnRepository;
  createJobRepository: CreateJobRepository;
  llmStreamClient: LlmStreamClient;
  revisionStore: RevisionStore;
  previewJobQueue: JobQueueProducer<PreviewJobPayload>;
  eventPublisher: WorkerEventPublisher;
  parseArtifact: (xml: string) => ParsedBoltArtifact;
  createIncrementalParser: (handlers: IncrementalBoltParserHandlers) => {
    pushChunk(text: string): Promise<void>;
  };
  serializeTranscript: (input: TurnTranscriptXmlInput) => string;
  buildFullAppFiles: BuildFullAppFiles;
  configuration: Pick<
    ServiceConfiguration,
    'codegenModel' | 'fallbackModel' | 'codegenTemperature' | 'codegenComponentLibraryMaxCharacters'
  >;
  clock: Clock;
};
