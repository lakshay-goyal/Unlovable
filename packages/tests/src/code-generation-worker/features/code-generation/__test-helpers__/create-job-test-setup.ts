/**
 * Builds a `CreateGenerationJobProcessor` wired to spec 00 fakes and returns every fake, so spec 06
 * tests can assert stored state, recorded events and queued preview jobs.
 */
/**
 * Builds a `CreateGenerationJobProcessor` wired to spec 00 fakes and returns every fake, so spec 06
 * tests can assert stored state, recorded events and queued preview jobs.
 */
import {
  CreateGenerationJobProcessor,
  type CreateGenerationJobProcessorDependencies,
} from 'code-generation-worker/src/features/code-generation/create/create-job-processor.ts';
import { buildFullAppFilesFromStarterAndGeneratedFiles } from 'code-generation-worker/src/features/code-generation/create/starter-app-files.ts';
import { createWorkerEventPublisher } from 'code-generation-worker/src/features/events/worker-event-publisher.ts';

import { buildCodegenEventStreamKey, buildProjectEventStreamKey } from '@repo/utils/constants';

import {
  FakeClock,
  InMemoryJobEventStream,
  InMemoryJobQueueProducer,
} from '../../../../durable-job-runtime/testing';
import { InMemoryRevisionStore } from '../../../../project-revisions/testing';
import { FakeLlmStreamClient } from '../../../testing/fake-llm-stream-client';
import { InMemoryTurnRepository } from '../../../testing/in-memory-turn-repository';

import {
  TEST_CODEGEN_MODEL,
  TEST_FALLBACK_MODEL,
  buildCreateJobPayload,
  buildJobHandlerContext,
  buildTurnRecord,
} from './create-job-payload';
import {
  createFixtureIncrementalParser,
  parseFixtureBoltArtifact,
} from './fixture-bolt-artifact-parser';
import { InMemoryCreateJobRepository } from './in-memory-create-job-repository';

import type {
  CodeGenerationStreamEvent,
  CodegenCreateJobPayload,
  PreviewEnsureReason,
  PreviewJobPayload,
  ProjectStreamEvent,
  TurnStatus,
} from '@repo/shared-types';
import type {
  EnqueueJobInput,
  EnqueueJobResult,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

export * from './create-job-payload';

/** Preview queue whose enqueue throws for the reasons a test lists (Redis down). */
class ControllablePreviewJobQueue extends InMemoryJobQueueProducer<PreviewJobPayload> {
  private readonly failingReasons = new Set<PreviewEnsureReason>();

  failEnqueueForReason(reason: PreviewEnsureReason): void {
    this.failingReasons.add(reason);
  }

  override async enqueueJob(input: EnqueueJobInput<PreviewJobPayload>): Promise<EnqueueJobResult> {
    const payload = input.payload;
    if (payload.kind === 'preview.ensure' && this.failingReasons.has(payload.reason)) {
      throw new Error('Redis connection refused while enqueueing the preview job.');
    }
    return super.enqueueJob(input);
  }
}

/**
 * Seeds a turn (default `queued`) and a `queued` code generation row for the payload, and wires the
 * processor. `overrides` replaces any dependency.
 */
export function createCreateJobTestSetup(
  input: {
    payload?: CodegenCreateJobPayload;
    componentLibraryMaxCharacters?: number;
    turnStatus?: TurnStatus | 'missing';
    deltaSize?: number;
    overrides?: Partial<CreateGenerationJobProcessorDependencies>;
  } = {}
) {
  const payload = input.payload ?? buildCreateJobPayload();
  const clock = new FakeClock(new Date('2026-11-28T10:00:00.000Z'));
  const turnRepository = new InMemoryTurnRepository(clock);
  const createJobRepository = new InMemoryCreateJobRepository();
  const llmStreamClient = new FakeLlmStreamClient(input.deltaSize ?? 64);
  const revisionStore = new InMemoryRevisionStore();
  const previewJobQueue = new ControllablePreviewJobQueue();
  const eventStream = new InMemoryJobEventStream();
  const eventPublisher = createWorkerEventPublisher(eventStream);

  const turnStatus = input.turnStatus ?? 'queued';
  if (turnStatus !== 'missing') {
    turnRepository.turns.set(payload.turnId, buildTurnRecord(payload, turnStatus));
  }
  createJobRepository.addCodeGeneration(payload.codeGenerationId, 'queued');

  const dependencies: CreateGenerationJobProcessorDependencies = {
    turnRepository,
    createJobRepository,
    llmStreamClient,
    revisionStore,
    previewJobQueue,
    eventPublisher,
    parseArtifact: parseFixtureBoltArtifact,
    createIncrementalParser: createFixtureIncrementalParser,
    serializeTranscript: (transcript) =>
      `<turnTranscript>${JSON.stringify(transcript)}</turnTranscript>`,
    buildFullAppFiles: buildFullAppFilesFromStarterAndGeneratedFiles,
    configuration: {
      codegenModel: TEST_CODEGEN_MODEL,
      fallbackModel: TEST_FALLBACK_MODEL,
      codegenTemperature: 0.2,
      codegenComponentLibraryMaxCharacters: input.componentLibraryMaxCharacters ?? 120_000,
    },
    clock,
    ...input.overrides,
  };

  const processor = new CreateGenerationJobProcessor(dependencies);

  return {
    payload,
    context: buildJobHandlerContext(),
    clock,
    turnRepository,
    createJobRepository,
    llmStreamClient,
    revisionStore,
    previewJobQueue,
    eventStream,
    processor,
    run: () => processor.processCreateJob(payload, buildJobHandlerContext()),
    turn: () => turnRepository.turns.get(payload.turnId) ?? null,
    codeGenerationRow: () => createJobRepository.rows.get(payload.codeGenerationId) ?? null,
    projectEvents: (): ProjectStreamEvent[] =>
      eventStream
        .eventsForStream<ProjectStreamEvent>(buildProjectEventStreamKey(payload.projectId))
        .map((entry) => entry.event),
    legacyEvents: (): CodeGenerationStreamEvent[] =>
      eventStream
        .eventsForStream<CodeGenerationStreamEvent>(
          buildCodegenEventStreamKey(payload.codeGenerationId)
        )
        .map((entry) => entry.event),
  };
}
