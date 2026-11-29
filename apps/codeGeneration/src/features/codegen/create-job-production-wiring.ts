/**
 * The real collaborators of the create job processor (spec 06 of feature 001-architecture-revamp):
 * Postgres repositories, the OpenRouter stream client, the revision store, the preview job stream
 * and the Bolt parsers. Tests build the processor with fakes instead. Nothing here opens a
 * connection when imported; each client connects on first use.
 */
import {
  IncrementalBoltArtifactParser,
  parseBoltArtifactXml,
  serializeTurnTranscriptXml,
} from '@repo/artifact-xml';
import { PREVIEW_ENSURE_DEDUPLICATE_SECONDS, PREVIEW_JOBS_STREAM } from '@repo/config/constants';
import { RedisStreamJobQueue, systemClock } from '@repo/pipeline-runtime';
import { createRevisionStoreFromEnvironment } from '@repo/revisions';

import { serviceConfiguration } from '../../config/service-config';
import { workerEventPublisher } from '../events/worker-event-publisher';
import { createOpenRouterLlmStreamClient } from '../llm/openrouter-llm-stream-client';
import { turnRepository } from '../turns/turn-repository';

import { createJobRepository } from './create-job-repository';
import { buildFullAppFilesFromStarterAndGeneratedFiles } from './starter-app-files';

import type { CreateGenerationJobProcessorDependencies } from './create-job-processor';
import type { PreviewJobPayload } from '@repo/types';

export function buildProductionCreateJobProcessorDependencies(): CreateGenerationJobProcessorDependencies {
  return {
    turnRepository,
    createJobRepository,
    llmStreamClient: createOpenRouterLlmStreamClient(),
    revisionStore: createRevisionStoreFromEnvironment(),
    previewJobQueue: new RedisStreamJobQueue<PreviewJobPayload>({
      redisUrl: serviceConfiguration.redisUrl,
      streamKey: PREVIEW_JOBS_STREAM,
      defaultDeduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
    }),
    eventPublisher: workerEventPublisher,
    parseArtifact: parseBoltArtifactXml,
    createIncrementalParser: (handlers) => new IncrementalBoltArtifactParser(handlers),
    serializeTranscript: serializeTurnTranscriptXml,
    buildFullAppFiles: buildFullAppFilesFromStarterAndGeneratedFiles,
    configuration: serviceConfiguration,
    clock: systemClock,
  };
}
