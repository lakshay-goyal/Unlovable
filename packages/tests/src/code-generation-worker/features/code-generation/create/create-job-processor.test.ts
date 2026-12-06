import { describe, expect, test } from 'bun:test';
import { mapCreateJobErrorToTurnFailure } from 'code-generation-worker/src/features/code-generation/create/create-job-processor.ts';
import {
  buildCreateGenerationMessages,
  selectComponentLibraryForPrompt,
} from 'code-generation-worker/src/features/code-generation/prompts/create-prompts.ts';
import { LlmCallFailedError } from 'code-generation-worker/src/features/llm/llm-types.ts';

import { PermanentJobFailure } from '@repo/durable-job-runtime';
import { RevisionConflictError, RevisionNotFoundError } from '@repo/project-revisions';
import { PREVIEW_ENSURE_DEDUPLICATE_SECONDS, buildPreviewEnsureJobId } from '@repo/utils/constants';
import { MODEL_PROVIDER_FAILED_MESSAGE } from '@repo/utils/constants/services/code-generation-worker';

import {
  TEST_CODEGEN_MODEL,
  TEST_FALLBACK_MODEL,
  TEST_JOB_ID,
  TEST_WORKER_NAME,
  buildCreateJobPayload,
  buildLibraryComponent,
  createCreateJobTestSetup,
} from '../__test-helpers__/create-job-test-setup';
import { readCreateReplyFixture } from '../__test-helpers__/fixture-bolt-artifact-parser';

import type {
  CodeGenerationStreamEvent,
  ProjectStreamEvent,
  TurnFailureReason,
} from '@repo/shared-types';
import type {
  LlmChatRequest,
  LlmChatResult,
  LlmFailureReason,
  LlmStreamClient,
  LlmStreamHandlers,
} from '@repo/shared-types/code-generation-worker/features/llm/llm-types';

const NOW = '2026-11-28T10:00:00.000Z';
const FIXTURE_TITLE = 'Pet adoption landing page';

async function setupWithLandingPageReply(
  input: Parameters<typeof createCreateJobTestSetup>[0] = {}
) {
  const setup = createCreateJobTestSetup(input);
  setup.llmStreamClient.scriptResult({
    text: await readCreateReplyFixture('landing-page-create-reply'),
  });
  return setup;
}

function eventTypes(events: { type: string }[]): string[] {
  return events.map((event) => event.type);
}

function legacyEventsOfType<TType extends CodeGenerationStreamEvent['type']>(
  events: CodeGenerationStreamEvent[],
  type: TType
): Extract<CodeGenerationStreamEvent, { type: TType }>[] {
  return events.filter(
    (event): event is Extract<CodeGenerationStreamEvent, { type: TType }> => event.type === type
  );
}

function projectEventsOfType<TType extends ProjectStreamEvent['type']>(
  events: ProjectStreamEvent[],
  type: TType
): Extract<ProjectStreamEvent, { type: TType }>[] {
  return events.filter(
    (event): event is Extract<ProjectStreamEvent, { type: TType }> => event.type === type
  );
}

describe('CreateGenerationJobProcessor happy path', () => {
  // TP06 (R6, R11, R12)
  test('TP06 a successful create job completes the turn and the row, stores revision 1 and queues warm then apply preview jobs', async () => {
    const setup = await setupWithLandingPageReply();
    const { payload } = setup;

    await setup.run();

    const turn = setup.turn();
    expect(turn?.status).toBe('completed');
    expect(turn?.resultRevisionId).toBe('rev_1');
    expect(turn?.assistantSummary).toBe(FIXTURE_TITLE);
    expect(turn?.turnXmlKey).not.toBeNull();

    const row = setup.codeGenerationRow();
    expect(row?.status).toBe('completed');
    expect(row?.workerId).toBe(TEST_WORKER_NAME);
    expect(row?.artifactXml).toBeNull();
    expect(row?.files).toBeNull();
    expect(row?.actions).toBeNull();

    expect(setup.revisionStore.headRevisionIdByProject.get(payload.projectId)).toBe('rev_1');
    const storedFiles = await setup.revisionStore.loadRevisionFiles({
      projectId: payload.projectId,
      revisionId: 'rev_1',
    });
    const storedPaths = storedFiles.map((file) => file.path);
    expect(storedPaths).toContain('src/App.tsx');
    expect(storedPaths).toContain('src/components/hero.tsx');
    expect(storedPaths).toContain('index.html');
    const storedPackage = JSON.parse(
      storedFiles.find((file) => file.path === 'package.json')?.content ?? '{}'
    ) as { dependencies: Record<string, string> };
    expect(storedPackage.dependencies['lucide-react']).toBe('^0.500.0');
    expect(storedPackage.dependencies['react-dom']).toBeDefined();

    expect(setup.previewJobQueue.enqueuedJobs).toEqual([
      {
        jobId: buildPreviewEnsureJobId(payload.projectId, null),
        payload: {
          kind: 'preview.ensure',
          projectId: payload.projectId,
          userId: payload.userId,
          revisionId: null,
          triggeredByTurnId: payload.turnId,
          reason: 'warm_for_create',
        },
        deduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
      },
      {
        jobId: buildPreviewEnsureJobId(payload.projectId, 'rev_1'),
        payload: {
          kind: 'preview.ensure',
          projectId: payload.projectId,
          userId: payload.userId,
          revisionId: 'rev_1',
          triggeredByTurnId: payload.turnId,
          reason: 'revision_committed',
        },
        deduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
      },
    ]);
  });

  // TP07 (R6, R8, R12)
  test('TP07 the happy path publishes claimed, turn_started, one artifact_metadata, ordered xml_chunks, revision_committed, turn_completed and completed', async () => {
    const fixtureText = await readCreateReplyFixture('landing-page-create-reply');
    const setup = createCreateJobTestSetup({ deltaSize: 32 });
    setup.llmStreamClient.scriptResult({ text: fixtureText });
    const { payload } = setup;
    const legacyBase = {
      jobId: TEST_JOB_ID,
      codeGenerationId: payload.codeGenerationId,
      planId: payload.planId,
      workerId: TEST_WORKER_NAME,
      createdAt: NOW,
    };

    await setup.run();

    const milestoneOrder = setup.eventStream.publishedMessages
      .map((published) => (published.message as unknown as { type: string }).type)
      .filter((type) => type !== 'xml_chunk');
    expect(milestoneOrder).toEqual([
      'claimed',
      'turn_started',
      'artifact_metadata',
      'revision_committed',
      'turn_completed',
      'completed',
    ]);

    const legacyEvents = setup.legacyEvents();
    expect(legacyEvents[0]).toEqual({
      type: 'claimed',
      ...legacyBase,
      message: 'Worker started generating code.',
    });
    expect(legacyEventsOfType(legacyEvents, 'artifact_metadata')).toEqual([
      {
        type: 'artifact_metadata',
        ...legacyBase,
        artifactId: 'pet-adoption-landing',
        title: FIXTURE_TITLE,
      },
    ]);
    const chunks = legacyEventsOfType(legacyEvents, 'xml_chunk');
    expect(chunks.length).toBe(Math.ceil(fixtureText.length / 32));
    expect(chunks.map((chunk) => chunk.chunkIndex)).toEqual(chunks.map((_, index) => index));
    expect(chunks.map((chunk) => chunk.delta).join('')).toBe(fixtureText);
    expect(chunks[0]).toMatchObject({ ...legacyBase, type: 'xml_chunk', chunkIndex: 0 });
    expect(legacyEvents.at(-1)).toEqual({
      type: 'completed',
      ...legacyBase,
      filesCount: 3,
      actionsCount: 4,
    });

    const projectEvents = setup.projectEvents();
    expect(eventTypes(projectEvents)).toEqual([
      'turn_started',
      'revision_committed',
      'turn_completed',
    ]);
    expect(projectEvents[0]).toEqual({
      type: 'turn_started',
      projectId: payload.projectId,
      turnId: payload.turnId,
      kind: 'create',
      createdAt: NOW,
    });
    const storedFiles = await setup.revisionStore.loadRevisionFiles({
      projectId: payload.projectId,
      revisionId: 'rev_1',
    });
    const [committedEvent] = projectEventsOfType(projectEvents, 'revision_committed');
    expect(committedEvent).toMatchObject({
      projectId: payload.projectId,
      turnId: payload.turnId,
      revisionId: 'rev_1',
      revisionNumber: 1,
      source: 'create',
      fileCount: storedFiles.length,
      createdAt: NOW,
    });
    expect([...(committedEvent?.changedPaths ?? [])].sort()).toEqual(
      storedFiles.map((file) => file.path).sort()
    );
    expect(projectEvents[2]).toEqual({
      type: 'turn_completed',
      projectId: payload.projectId,
      turnId: payload.turnId,
      revisionId: 'rev_1',
      summary: FIXTURE_TITLE,
      createdAt: NOW,
    });
  });

  // TP08 (R6)
  test('TP08 the model request uses purpose create, prompt version create@4, the configured models and the boltAction boundary tag', async () => {
    const setup = await setupWithLandingPageReply();
    const { payload } = setup;

    await setup.run();

    expect(setup.llmStreamClient.requests).toEqual([
      {
        purpose: 'create',
        promptVersion: 'create@4',
        model: TEST_CODEGEN_MODEL,
        fallbackModel: TEST_FALLBACK_MODEL,
        messages: buildCreateGenerationMessages(
          payload,
          selectComponentLibraryForPrompt(payload.generatedPlan, 120_000)
        ),
        temperature: 0.2,
        maxOutputTokens: null,
        turnId: payload.turnId,
        codeGenerationId: payload.codeGenerationId,
        continuationBoundaryTag: '</boltAction>',
      },
    ]);
  });
});

describe('CreateGenerationJobProcessor component library', () => {
  function readUserRequest(setup: { llmStreamClient: { requests: LlmChatRequest[] } }) {
    const userMessage = setup.llmStreamClient.requests[0]?.messages.at(-1);
    return JSON.parse(userMessage?.content ?? '{}') as {
      approvedPlan: { components?: Array<{ content: string }> };
      componentLibrary?: Array<{ componentType: string; content: string }>;
      omittedComponentTypes?: string[];
    };
  }

  test('sends the full source of every ranked plan component to the create model', async () => {
    const hero = buildLibraryComponent();
    const pricing = buildLibraryComponent({
      componentType: 'PricingTable',
      source: 'Components/PricingTable/2.md',
      priority: 2,
      content: 'export function Pricing() { return <table />; }',
    });
    const payload = buildCreateJobPayload({
      generatedPlan: {
        title: 'Pet adoption plan',
        summary: 'A landing page.',
        sections: [],
        components: [hero, pricing],
        designMarkdown: '# Design',
      },
    });
    const setup = await setupWithLandingPageReply({ payload });

    await setup.run();

    const request = readUserRequest(setup);
    expect(request.componentLibrary?.map((entry) => [entry.componentType, entry.content])).toEqual([
      ['HeroSection', hero.content],
      ['PricingTable', pricing.content],
    ]);
    expect(request.approvedPlan.components?.every((component) => component.content === '')).toBe(
      true
    );
  });

  test('leaves out a component whose source does not fit the configured budget and names it', async () => {
    const payload = buildCreateJobPayload({
      generatedPlan: {
        title: 'Pet adoption plan',
        summary: 'A landing page.',
        sections: [],
        components: [
          buildLibraryComponent({
            componentType: 'HeroSection',
            priority: 1,
            content: 'a'.repeat(40),
          }),
          buildLibraryComponent({ componentType: 'Gallery', priority: 2, content: 'b'.repeat(80) }),
        ],
      },
    });
    const setup = await setupWithLandingPageReply({ payload, componentLibraryMaxCharacters: 100 });

    await setup.run();

    const request = readUserRequest(setup);
    expect(request.componentLibrary?.map((entry) => entry.componentType)).toEqual(['HeroSection']);
    expect(request.omittedComponentTypes).toEqual(['Gallery']);
  });
});

describe('CreateGenerationJobProcessor replays and missing turns', () => {
  // TP09 (R4, E2)
  test('TP09 a job for an already completed turn calls no model, publishes nothing and queues nothing', async () => {
    const setup = await setupWithLandingPageReply({ turnStatus: 'completed' });

    await setup.run();

    expect(setup.llmStreamClient.requests).toEqual([]);
    expect(setup.eventStream.publishedMessages).toEqual([]);
    expect(setup.previewJobQueue.enqueuedJobs).toEqual([]);
    expect(setup.codeGenerationRow()?.status).toBe('queued');
    expect(setup.turn()?.status).toBe('completed');
  });

  // TP10 (R4, R11, E1)
  test('TP10 a retried running turn whose revision was already committed finishes with the original revision', async () => {
    const setup = await setupWithLandingPageReply({ turnStatus: 'running' });
    const { payload } = setup;
    const firstCommit = await setup.revisionStore.commitRevision({
      projectId: payload.projectId,
      turnId: payload.turnId,
      parentRevisionId: null,
      source: 'create',
      techStack: payload.techStack,
      title: 'From the crashed attempt',
      files: [{ path: 'src/App.tsx', content: 'export default function App() { return 1; }\n' }],
    });

    await setup.run();

    expect(setup.turn()?.status).toBe('completed');
    expect(setup.turn()?.resultRevisionId).toBe(firstCommit.revisionId);
    expect(setup.revisionStore.headRevisionIdByProject.get(payload.projectId)).toBe(
      firstCommit.revisionId
    );
    expect(
      await setup.revisionStore.loadRevisionFiles({
        projectId: payload.projectId,
        revisionId: firstCommit.revisionId,
      })
    ).toEqual([{ path: 'src/App.tsx', content: 'export default function App() { return 1; }\n' }]);
    await expect(
      setup.revisionStore.loadRevisionFiles({ projectId: payload.projectId, revisionId: 'rev_2' })
    ).rejects.toBeInstanceOf(RevisionNotFoundError);
  });

  // TP11 (R5, E3)
  test('TP11 a job whose turn does not exist throws PermanentJobFailure without calling the model', async () => {
    const setup = await setupWithLandingPageReply({ turnStatus: 'missing' });

    await expect(setup.run()).rejects.toBeInstanceOf(PermanentJobFailure);
    expect(setup.llmStreamClient.requests).toEqual([]);
  });
});

describe('CreateGenerationJobProcessor stacks without preview and empty replies', () => {
  // TP12 (R7, E4)
  test('TP12 a react-native job marks the sandbox unsupported, publishes the unsupported status and queues no preview job', async () => {
    const setup = await setupWithLandingPageReply({
      payload: buildCreateJobPayload({ techStack: 'react-native' }),
    });
    const message = 'Preview is only available for React and Next.js projects.';

    await setup.run();

    const row = setup.codeGenerationRow();
    expect(row?.sandboxStatus).toBe('unsupported');
    expect(row?.sandboxErrorMessage).toBe(message);
    expect(legacyEventsOfType(setup.legacyEvents(), 'sandbox_status')).toEqual([
      expect.objectContaining({
        type: 'sandbox_status',
        jobId: TEST_JOB_ID,
        codeGenerationId: setup.payload.codeGenerationId,
        status: 'unsupported',
        message,
      }),
    ]);
    expect(setup.previewJobQueue.enqueuedJobs).toEqual([]);
    expect(setup.turn()?.status).toBe('completed');
  });

  // TP13 (R9, E9)
  test('TP13 a reply with only a shell action fails the turn with no_changes and commits nothing', async () => {
    const setup = createCreateJobTestSetup();
    setup.llmStreamClient.scriptResult({
      text: await readCreateReplyFixture('empty-create-reply'),
    });
    const message = 'The model finished without writing any files.';

    await setup.run();

    expect(setup.turn()?.status).toBe('failed');
    expect(setup.turn()?.failureReason).toBe('no_changes');
    expect(setup.turn()?.errorMessage).toBe(message);
    expect(setup.codeGenerationRow()?.status).toBe('failed');
    expect(setup.revisionStore.headRevisionIdByProject.size).toBe(0);
    expect(projectEventsOfType(setup.projectEvents(), 'turn_failed')).toEqual([
      expect.objectContaining({ reason: 'no_changes', message }),
    ]);
    expect(legacyEventsOfType(setup.legacyEvents(), 'error')).toEqual([
      expect.objectContaining({ message }),
    ]);
  });
});

describe('CreateGenerationJobProcessor failures', () => {
  const llmFailures: {
    reason: LlmFailureReason;
    turnReason: TurnFailureReason;
    message: string;
  }[] = [
    {
      reason: 'idle_timeout',
      turnReason: 'llm_timeout',
      message: 'The model took too long to answer. Please try again.',
    },
    {
      reason: 'truncated',
      turnReason: 'llm_truncated',
      message: 'The model reply was too long and got cut off. Try a smaller request.',
    },
    {
      reason: 'provider_error',
      turnReason: 'llm_provider_error',
      message: MODEL_PROVIDER_FAILED_MESSAGE,
    },
  ];

  for (const failure of llmFailures) {
    // TP14 (R13, E10)
    test(`TP14 a ${failure.reason} model failure fails the turn with ${failure.turnReason} and does not throw`, async () => {
      const setup = createCreateJobTestSetup();
      setup.llmStreamClient.scriptError(new LlmCallFailedError(failure.reason, 'upstream 502'));

      await setup.run();

      const turn = setup.turn();
      expect(turn?.status).toBe('failed');
      expect(turn?.failureReason).toBe(failure.turnReason);
      expect(turn?.errorMessage).toBe(failure.message);
      expect(setup.codeGenerationRow()?.status).toBe('failed');
      expect(setup.codeGenerationRow()?.errorMessage).toBe(failure.message);
      expect(projectEventsOfType(setup.projectEvents(), 'turn_failed')).toEqual([
        {
          type: 'turn_failed',
          projectId: setup.payload.projectId,
          turnId: setup.payload.turnId,
          reason: failure.turnReason,
          message: failure.message,
          createdAt: NOW,
        },
      ]);
      expect(legacyEventsOfType(setup.legacyEvents(), 'error')).toEqual([
        {
          type: 'error',
          jobId: TEST_JOB_ID,
          codeGenerationId: setup.payload.codeGenerationId,
          planId: setup.payload.planId,
          workerId: TEST_WORKER_NAME,
          message: failure.message,
          createdAt: NOW,
        },
      ]);
    });
  }

  // TP15 (R14)
  test('TP15 a revision conflict fails the turn with conflict', async () => {
    const setup = await setupWithLandingPageReply();
    setup.revisionStore.failNextCommitWith(new RevisionConflictError('head moved'));

    await setup.run();

    expect(setup.turn()?.status).toBe('failed');
    expect(setup.turn()?.failureReason).toBe('conflict');
    expect(setup.turn()?.errorMessage).toBe(
      'The project changed while this generation was running.'
    );
    expect(setup.codeGenerationRow()?.status).toBe('failed');
  });

  test('TP15 an infrastructure error during the commit is rethrown and leaves the turn running', async () => {
    const setup = await setupWithLandingPageReply();
    setup.revisionStore.failNextCommitWith(new Error('connection refused'));

    await expect(setup.run()).rejects.toThrow('connection refused');

    expect(setup.turn()?.status).toBe('running');
    expect(projectEventsOfType(setup.projectEvents(), 'turn_failed')).toEqual([]);
  });

  // TP16 (R15, E12)
  test('TP16 a failing apply-job enqueue still leaves the turn completed and the events published', async () => {
    const setup = await setupWithLandingPageReply();
    setup.previewJobQueue.failEnqueueForReason('revision_committed');

    await setup.run();

    expect(setup.turn()?.status).toBe('completed');
    expect(eventTypes(setup.projectEvents())).toEqual([
      'turn_started',
      'revision_committed',
      'turn_completed',
    ]);
    expect(setup.legacyEvents().at(-1)?.type).toBe('completed');
    expect(setup.previewJobQueue.enqueuedJobs.map((job) => job.payload)).toEqual([
      expect.objectContaining({ reason: 'warm_for_create' }),
    ]);
  });

  // TP17 (R11)
  test('TP17 a transcript save that throws still completes the turn with no transcript key', async () => {
    const setup = await setupWithLandingPageReply();
    setup.revisionStore.saveTurnTranscriptXml = async () => {
      throw new Error('S3 unavailable');
    };

    await setup.run();

    expect(setup.turn()?.status).toBe('completed');
    expect(setup.turn()?.resultRevisionId).toBe('rev_1');
    expect(setup.turn()?.turnXmlKey).toBeNull();
  });

  // TP18 (R11, E13)
  test('TP18 when the reaper fails the turn mid-stream the revision is still committed and events still published', async () => {
    const setup = createCreateJobTestSetup();
    const fixtureText = await readCreateReplyFixture('landing-page-create-reply');
    const reaperRacingClient: LlmStreamClient = {
      async streamChatCompletion(request, handlers) {
        await setup.turnRepository.markTurnAsFailed({
          turnId: setup.payload.turnId,
          reason: 'stale_job',
          message: 'The turn ran too long.',
        });
        setup.llmStreamClient.scriptResult({ text: fixtureText });
        return setup.llmStreamClient.streamChatCompletion(request, handlers);
      },
    };
    const racingSetup = createCreateJobTestSetup({
      overrides: {
        llmStreamClient: reaperRacingClient,
        turnRepository: setup.turnRepository,
        revisionStore: setup.revisionStore,
        previewJobQueue: setup.previewJobQueue,
        createJobRepository: setup.createJobRepository,
      },
    });

    await racingSetup.run();

    expect(setup.revisionStore.headRevisionIdByProject.get(setup.payload.projectId)).toBe('rev_1');
    expect(setup.turn()?.status).toBe('failed');
    expect(setup.turn()?.failureReason).toBe('stale_job');
    expect(eventTypes(racingSetup.projectEvents())).toEqual([
      'turn_started',
      'revision_committed',
      'turn_completed',
    ]);
    expect(racingSetup.legacyEvents().at(-1)?.type).toBe('completed');
  });
});

describe('CreateGenerationJobProcessor streaming', () => {
  // TP27 (R8, R10)
  test('TP27 every streamed delta is published but the revision is built from the final reply text only', async () => {
    const fixtureText = await readCreateReplyFixture('landing-page-create-reply');
    const openingTag =
      '<boltArtifact id="pet-adoption-landing" title="Pet adoption landing page">\n';
    const deltas = [
      openingTag,
      '<boltAction type="file" filePath="src/abandoned.tsx"><![CDATA[export const cut',
      fixtureText.slice(openingTag.length),
    ];
    const continuationClient: LlmStreamClient = {
      async streamChatCompletion(
        request: LlmChatRequest,
        handlers?: LlmStreamHandlers
      ): Promise<LlmChatResult> {
        for (const [chunkIndex, delta] of deltas.entries()) {
          await handlers?.onTextDelta?.(delta, chunkIndex);
        }
        return {
          text: fixtureText,
          finishReason: 'stop',
          modelUsed: request.model,
          inputTokens: null,
          outputTokens: null,
          latencyMs: 0,
          timeToFirstTokenMs: null,
          continuationCount: 1,
        };
      },
    };
    const setup = createCreateJobTestSetup({ overrides: { llmStreamClient: continuationClient } });

    await setup.run();

    const chunks = legacyEventsOfType(setup.legacyEvents(), 'xml_chunk');
    expect(chunks.map((chunk) => [chunk.chunkIndex, chunk.delta])).toEqual(
      deltas.map((delta, index) => [index, delta])
    );
    const storedPaths = (
      await setup.revisionStore.loadRevisionFiles({
        projectId: setup.payload.projectId,
        revisionId: 'rev_1',
      })
    ).map((file) => file.path);
    expect(storedPaths).toContain('src/components/hero.tsx');
    expect(storedPaths).not.toContain('src/abandoned.tsx');
  });
});

describe('CreateGenerationJobProcessor unsafe paths', () => {
  // TP29 (R10, E5)
  test('TP29 unsafe generated paths are left out of the revision and each one is announced with a warn stage_log', async () => {
    const setup = createCreateJobTestSetup();
    setup.llmStreamClient.scriptResult({
      text: await readCreateReplyFixture('unsafe-path-create-reply'),
    });

    await setup.run();

    const storedPaths = (
      await setup.revisionStore.loadRevisionFiles({
        projectId: setup.payload.projectId,
        revisionId: 'rev_1',
      })
    ).map((file) => file.path);
    expect(storedPaths).toContain('src/App.tsx');
    expect(storedPaths.some((path) => path.includes('passwd'))).toBe(false);
    expect(storedPaths.some((path) => path.startsWith('node_modules/'))).toBe(false);
    expect(
      legacyEventsOfType(setup.legacyEvents(), 'stage_log').filter(
        (event) => event.stage === 'starter.merge.unsafe_path_dropped'
      )
    ).toEqual([
      expect.objectContaining({
        level: 'warn',
        message: 'Dropped a generated file with an unsafe path.',
        metadata: { path: '../../etc/passwd' },
      }),
      expect.objectContaining({
        level: 'warn',
        message: 'Dropped a generated file with an unsafe path.',
        metadata: { path: 'node_modules/x.js' },
      }),
    ]);
    expect(setup.turn()?.status).toBe('completed');
  });
});

describe('mapCreateJobErrorToTurnFailure', () => {
  const timeoutMessage = 'The model took too long to answer. Please try again.';
  const truncatedMessage = 'The model reply was too long and got cut off. Try a smaller request.';
  const cases: {
    reason: LlmFailureReason;
    expected: { reason: TurnFailureReason; message: string };
  }[] = [
    { reason: 'idle_timeout', expected: { reason: 'llm_timeout', message: timeoutMessage } },
    { reason: 'total_timeout', expected: { reason: 'llm_timeout', message: timeoutMessage } },
    { reason: 'truncated', expected: { reason: 'llm_truncated', message: truncatedMessage } },
    {
      reason: 'provider_error',
      expected: { reason: 'llm_provider_error', message: MODEL_PROVIDER_FAILED_MESSAGE },
    },
    {
      reason: 'empty_response',
      expected: { reason: 'llm_provider_error', message: MODEL_PROVIDER_FAILED_MESSAGE },
    },
    {
      reason: 'content_filtered',
      expected: { reason: 'llm_provider_error', message: MODEL_PROVIDER_FAILED_MESSAGE },
    },
    {
      reason: 'missing_api_key',
      expected: { reason: 'llm_provider_error', message: MODEL_PROVIDER_FAILED_MESSAGE },
    },
  ];

  for (const testCase of cases) {
    // TP28 (R13)
    test(`TP28 the ${testCase.reason} model failure maps to ${testCase.expected.reason}`, () => {
      expect(
        mapCreateJobErrorToTurnFailure(new LlmCallFailedError(testCase.reason, 'boom'))
      ).toEqual(testCase.expected);
    });
  }

  // TP28 (R13, R14)
  test('TP28 a revision conflict maps to conflict while permanent and unknown errors map to null', () => {
    expect(mapCreateJobErrorToTurnFailure(new RevisionConflictError('moved'))).toEqual({
      reason: 'conflict',
      message: 'The project changed while this generation was running.',
    });
    expect(mapCreateJobErrorToTurnFailure(new PermanentJobFailure('bad job'))).toBeNull();
    expect(mapCreateJobErrorToTurnFailure(new Error('connection refused'))).toBeNull();
  });
});

describe('CreateGenerationJobProcessor releases the warm sandbox of a failed create', () => {
  test('a failed create queues a preview stop after the warm ensure, so the warmed sandbox is not kept alive', async () => {
    const setup = createCreateJobTestSetup();
    setup.llmStreamClient.scriptError(new LlmCallFailedError('provider_error', 'upstream 502'));

    await setup.run();

    expect(setup.turn()?.status).toBe('failed');
    expect(setup.previewJobQueue.enqueuedJobs.map((job) => job.payload)).toEqual([
      expect.objectContaining({ kind: 'preview.ensure', revisionId: null }),
      {
        kind: 'preview.stop',
        projectId: setup.payload.projectId,
        userId: setup.payload.userId,
        reason: 'create_failed',
      },
    ]);
  });

  test('a successful create queues no preview stop', async () => {
    const setup = await setupWithLandingPageReply({});

    await setup.run();

    expect(setup.turn()?.status).toBe('completed');
    expect(
      setup.previewJobQueue.enqueuedJobs.filter((job) => job.payload.kind === 'preview.stop')
    ).toEqual([]);
  });
});
