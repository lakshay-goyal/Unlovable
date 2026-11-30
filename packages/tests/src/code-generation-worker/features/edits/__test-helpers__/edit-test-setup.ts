/**
 * Wires the edit and repair processors to spec 00 fakes and returns every fake, so spec 07 tests can
 * assert stored revisions, turn records, recorded LLM requests, project events and queued preview jobs.
 */
/**
 * Wires the edit and repair processors to spec 00 fakes and returns every fake, so spec 07 tests can
 * assert stored revisions, turn records, recorded LLM requests, project events and queued preview jobs.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { EditContextBuilder } from 'code-generation-worker/src/features/edits/context/edit-context-builder.ts';
import { RepositoryFilesContextProvider } from 'code-generation-worker/src/features/edits/context/repository-files-context-provider.ts';
import { EditApplyPipeline } from 'code-generation-worker/src/features/edits/edit-apply-pipeline.ts';
import {
  EditTurnJobProcessor,
  type EditTurnJobProcessorDependencies,
} from 'code-generation-worker/src/features/edits/edit-job-processor.ts';
import { RepairTurnJobProcessor } from 'code-generation-worker/src/features/edits/repair-job-processor.ts';
import { createWorkerEventPublisher } from 'code-generation-worker/src/features/events/worker-event-publisher.ts';

import { buildProjectEventStreamKey } from '@repo/utils/constants';

import {
  FakeClock,
  InMemoryJobEventStream,
  InMemoryJobQueueProducer,
} from '../../../../durable-job-runtime/testing';
import { InMemoryRevisionStore } from '../../../../project-revisions/testing';
import { FakeLlmStreamClient } from '../../../testing/fake-llm-stream-client';
import { InMemoryTurnRepository } from '../../../testing/in-memory-turn-repository';

import { applyEditsWithExactMatchOnly } from './exact-match-edit-applier';
import { parseFixtureEditsXml } from './fixture-edits-parser';

import type {
  CodegenEditJobPayload,
  CodegenRepairJobPayload,
  PreviewJobPayload,
  ProjectStreamEvent,
  TurnKind,
  TurnStatus,
} from '@repo/shared-types';
import type {
  EnqueueJobInput,
  EnqueueJobResult,
  JobHandlerContext,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';
import type { RevisionFile } from '@repo/shared-types/project-revisions/revision-types';
import type { TurnRecord } from 'code-generation-worker/src/features/turns/turn-repository.ts';

export const TEST_EDIT_MODEL = 'test/edit-model';
export const TEST_FALLBACK_MODEL = 'test/fallback-model';
export const TEST_TEMPERATURE = 0.2;
const TEST_JOB_ID = 'job-edit-1';
export const PROJECT_ID = 'project-1';
export const THREAD_ID = 'thread-1';
export const USER_ID = 'user-1';
const CREATE_TURN_ID = 'turn-create-1';
export const EDIT_TURN_ID = 'turn-edit-1';
export const REPAIR_TURN_ID = 'turn-repair-1';
export const BASE_REVISION_ID = 'rev_1';
export const EDIT_USER_MESSAGE = 'Make the hero background darker';

export function readEditFixture(name: string): string {
  return readFileSync(join(import.meta.dir, '..', '__fixtures__', name), 'utf8');
}

export function loadBaseAppFiles(): RevisionFile[] {
  return JSON.parse(readEditFixture('base-app-files.json')) as RevisionFile[];
}

/** Preview queue whose enqueue can be made to throw (Redis down). */
class ControllablePreviewJobQueue extends InMemoryJobQueueProducer<PreviewJobPayload> {
  private shouldFail = false;

  failEveryEnqueue(): void {
    this.shouldFail = true;
  }

  override async enqueueJob(input: EnqueueJobInput<PreviewJobPayload>): Promise<EnqueueJobResult> {
    if (this.shouldFail)
      throw new Error('Redis connection refused while enqueueing the preview job.');
    return super.enqueueJob(input);
  }
}

function buildEditJobPayload(
  overrides: Partial<CodegenEditJobPayload> = {}
): CodegenEditJobPayload {
  return {
    kind: 'codegen.edit',
    projectId: PROJECT_ID,
    threadId: THREAD_ID,
    turnId: EDIT_TURN_ID,
    userId: USER_ID,
    baseRevisionId: BASE_REVISION_ID,
    userMessage: EDIT_USER_MESSAGE,
    techStack: 'reactjs',
    ...overrides,
  };
}

export function buildRepairJobPayload(
  overrides: Partial<CodegenRepairJobPayload> = {}
): CodegenRepairJobPayload {
  return {
    kind: 'codegen.repair',
    projectId: PROJECT_ID,
    threadId: THREAD_ID,
    turnId: REPAIR_TURN_ID,
    parentTurnId: EDIT_TURN_ID,
    userId: USER_ID,
    baseRevisionId: BASE_REVISION_ID,
    repairAttempt: 1,
    errorText: readEditFixture('vite-error.txt'),
    techStack: 'reactjs',
    ...overrides,
  };
}

export function buildTurnRecord(input: {
  id: string;
  kind: TurnKind;
  status: TurnStatus;
  userMessage: string;
  createdAt: Date;
  overrides?: Partial<TurnRecord>;
}): TurnRecord {
  return {
    id: input.id,
    projectId: PROJECT_ID,
    threadId: THREAD_ID,
    userId: USER_ID,
    kind: input.kind,
    status: input.status,
    jobId: `job-${input.id}`,
    userMessage: input.userMessage,
    assistantSummary: null,
    planId: null,
    codeGenerationId: null,
    baseRevisionId: BASE_REVISION_ID,
    resultRevisionId: null,
    parentTurnId: null,
    repairAttempt: 0,
    turnXmlKey: null,
    failureReason: null,
    errorMessage: null,
    startedAt: input.status === 'queued' ? null : input.createdAt,
    completedAt: null,
    createdAt: input.createdAt,
    updatedAt: input.createdAt,
    ...input.overrides,
  };
}

function buildJobHandlerContext(): JobHandlerContext {
  return {
    jobId: TEST_JOB_ID,
    workerName: 'codegen-test-worker-1',
    attempt: 1,
    extendLease: async () => undefined,
  };
}

const CREATE_TURN_CREATED_AT = new Date('2026-11-28T09:00:00.000Z');
const CURRENT_TURN_CREATED_AT = new Date('2026-11-28T10:00:00.000Z');

/**
 * Seeds project-1 with base revision rev_1 (the Vite fixture app, committed by a completed create
 * turn), the current edit turn (default `queued`) and, for repairs, a completed parent edit turn
 * plus the repair turn. `overrides` replaces any dependency or configuration value.
 */
export async function createEditJobTestSetup(
  input: {
    currentTurnStatus?: TurnStatus | 'missing';
    deltaSize?: number;
    editThreadHistoryTurns?: number;
    editContextMaxCharacters?: number;
    overrides?: Partial<EditTurnJobProcessorDependencies>;
  } = {}
) {
  const clock = new FakeClock(new Date('2026-11-28T10:05:00.000Z'));
  const turnRepository = new InMemoryTurnRepository(clock);
  const revisionStore = new InMemoryRevisionStore();
  const llmStreamClient = new FakeLlmStreamClient(input.deltaSize ?? 64);
  const previewJobQueue = new ControllablePreviewJobQueue();
  const eventStream = new InMemoryJobEventStream();
  const eventPublisher = createWorkerEventPublisher(eventStream);
  const baseFiles = loadBaseAppFiles();

  await revisionStore.commitRevision({
    projectId: PROJECT_ID,
    turnId: CREATE_TURN_ID,
    parentRevisionId: null,
    source: 'create',
    techStack: 'reactjs',
    title: 'Pet shelter landing page',
    files: baseFiles,
  });
  turnRepository.projects.set(PROJECT_ID, {
    id: PROJECT_ID,
    userId: USER_ID,
    name: 'Pet shelter',
    techStack: 'reactjs',
    headRevisionId: BASE_REVISION_ID,
    originPlanId: null,
    designSystemKey: null,
    createdAt: CREATE_TURN_CREATED_AT,
    updatedAt: CREATE_TURN_CREATED_AT,
    archivedAt: null,
  });
  turnRepository.turns.set(
    CREATE_TURN_ID,
    buildTurnRecord({
      id: CREATE_TURN_ID,
      kind: 'create',
      status: 'completed',
      userMessage: 'Build a landing page for a pet adoption shelter',
      createdAt: CREATE_TURN_CREATED_AT,
      overrides: {
        baseRevisionId: null,
        resultRevisionId: BASE_REVISION_ID,
        assistantSummary: 'Built the pet shelter landing page.',
      },
    })
  );

  const currentTurnStatus = input.currentTurnStatus ?? 'queued';
  const editPayload = buildEditJobPayload();
  const repairPayload = buildRepairJobPayload();

  const dependencies: EditTurnJobProcessorDependencies = {
    turnRepository,
    revisionStore,
    llmStreamClient,
    previewJobQueue,
    eventPublisher,
    contextBuilder: new EditContextBuilder([new RepositoryFilesContextProvider()]),
    applyPipeline: new EditApplyPipeline({
      applyEdits: applyEditsWithExactMatchOnly,
      parseEdits: parseFixtureEditsXml,
      llmStreamClient,
      fuzzyMinimumSimilarity: 0.9,
      model: TEST_EDIT_MODEL,
      fallbackModel: TEST_FALLBACK_MODEL,
    }),
    parseEdits: parseFixtureEditsXml,
    serializeTranscript: (transcript) =>
      `<turnTranscript>${JSON.stringify(transcript)}</turnTranscript>`,
    configuration: {
      editModel: TEST_EDIT_MODEL,
      fallbackModel: TEST_FALLBACK_MODEL,
      codegenTemperature: TEST_TEMPERATURE,
      editContextMaxCharacters: input.editContextMaxCharacters ?? 60_000,
      editThreadHistoryTurns: input.editThreadHistoryTurns ?? 6,
    },
    clock,
    ...input.overrides,
  };

  const editProcessor = new EditTurnJobProcessor(dependencies);
  const repairProcessor = new RepairTurnJobProcessor(dependencies);

  /** Adds the current edit turn (the one the edit payload names) with the given status. */
  function seedCurrentEditTurn(): void {
    if (currentTurnStatus === 'missing') return;
    turnRepository.turns.set(
      EDIT_TURN_ID,
      buildTurnRecord({
        id: EDIT_TURN_ID,
        kind: 'edit',
        status: currentTurnStatus,
        userMessage: EDIT_USER_MESSAGE,
        createdAt: CURRENT_TURN_CREATED_AT,
      })
    );
  }

  /** Adds a completed parent edit turn and the current repair turn with the chosen status. */
  function seedRepairTurns(): void {
    turnRepository.turns.set(
      EDIT_TURN_ID,
      buildTurnRecord({
        id: EDIT_TURN_ID,
        kind: 'edit',
        status: 'completed',
        userMessage: EDIT_USER_MESSAGE,
        createdAt: CURRENT_TURN_CREATED_AT,
        overrides: {
          assistantSummary: 'Made the hero darker.',
          resultRevisionId: BASE_REVISION_ID,
        },
      })
    );
    if (currentTurnStatus === 'missing') return;
    turnRepository.turns.set(
      REPAIR_TURN_ID,
      buildTurnRecord({
        id: REPAIR_TURN_ID,
        kind: 'repair',
        status: currentTurnStatus,
        userMessage: 'Automatic repair: the preview failed to start.',
        createdAt: new Date('2026-11-28T10:01:00.000Z'),
        overrides: { parentTurnId: EDIT_TURN_ID, repairAttempt: 1 },
      })
    );
  }

  /** Adds `count` finished turns to the thread, numbered 1..count, oldest first, between create and now. */
  function seedEarlierEditTurns(count: number): void {
    for (let index = 1; index <= count; index += 1) {
      const createdAt = new Date(CREATE_TURN_CREATED_AT.getTime() + index * 60_000);
      turnRepository.turns.set(
        `turn-earlier-${index}`,
        buildTurnRecord({
          id: `turn-earlier-${index}`,
          kind: 'edit',
          status: 'completed',
          userMessage: `Earlier request number ${index}`,
          createdAt,
          overrides: { assistantSummary: `Earlier summary number ${index}` },
        })
      );
    }
  }

  /** Moves HEAD in both fakes, as a real commit does in one transaction. */
  function setProjectHead(revisionId: string): void {
    const projectRecord = turnRepository.projects.get(PROJECT_ID);
    if (projectRecord) {
      turnRepository.projects.set(PROJECT_ID, { ...projectRecord, headRevisionId: revisionId });
    }
  }

  return {
    clock,
    baseFiles,
    turnRepository,
    revisionStore,
    llmStreamClient,
    previewJobQueue,
    eventStream,
    editPayload,
    repairPayload,
    editProcessor,
    repairProcessor,
    seedCurrentEditTurn,
    seedRepairTurns,
    seedEarlierEditTurns,
    setProjectHead,
    runEdit: (payload: CodegenEditJobPayload = editPayload) =>
      editProcessor.processEditJob(payload, buildJobHandlerContext()),
    runRepair: (payload: CodegenRepairJobPayload = repairPayload) =>
      repairProcessor.processRepairJob(payload, buildJobHandlerContext()),
    turn: (turnId: string) => turnRepository.turns.get(turnId) ?? null,
    headRevisionId: () => revisionStore.headRevisionIdByProject.get(PROJECT_ID) ?? null,
    projectEvents: (): ProjectStreamEvent[] =>
      eventStream
        .eventsForStream<ProjectStreamEvent>(buildProjectEventStreamKey(PROJECT_ID))
        .map((entry) => entry.event),
  };
}
