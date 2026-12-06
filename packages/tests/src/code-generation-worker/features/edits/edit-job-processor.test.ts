import { describe, expect, test } from 'bun:test';
import { EDIT_SYSTEM_PROMPT } from 'code-generation-worker/src/features/edits/edit-prompts.ts';
import { LlmCallFailedError } from 'code-generation-worker/src/features/llm/llm-types.ts';

import { PermanentJobFailure } from '@repo/durable-job-runtime';
import { EmptyRevisionError, RevisionConflictError } from '@repo/project-revisions';
import { PREVIEW_ENSURE_DEDUPLICATE_SECONDS, buildPreviewEnsureJobId } from '@repo/utils/constants';
import { MODEL_PROVIDER_FAILED_MESSAGE } from '@repo/utils/constants/services/code-generation-worker';

import {
  BASE_REVISION_ID,
  EDIT_TURN_ID,
  EDIT_USER_MESSAGE,
  PROJECT_ID,
  TEST_EDIT_MODEL,
  TEST_FALLBACK_MODEL,
  TEST_TEMPERATURE,
  THREAD_ID,
  USER_ID,
  createEditJobTestSetup,
  readEditFixture,
} from './__test-helpers__/edit-test-setup';
import { buildPatchReplyXml } from './__test-helpers__/fixture-edits-parser';

import type { ProjectStreamEvent, TurnFailureReason } from '@repo/shared-types';
import type { LlmFailureReason } from '@repo/shared-types/code-generation-worker/features/llm/llm-types';

const HERO_PATH = 'src/components/hero.tsx';
const HERO_OVERLAY_PATH = 'src/components/hero-overlay.tsx';
const INDEX_CSS_PATH = 'src/index.css';
const FOOTER_PATH = 'src/components/footer.tsx';
const HERO_DARK_SUMMARY = 'Made the hero background darker and added a soft overlay.';
const TRANSCRIPT_KEY = `memory/${PROJECT_ID}/threads/${THREAD_ID}/turns/${EDIT_TURN_ID}.xml`;

/** A queued edit turn whose model answers with the hero-dark fixture (two patches + one create). */
async function createSuccessfulEditSetup(
  options: Parameters<typeof createEditJobTestSetup>[0] = {}
) {
  const setup = await createEditJobTestSetup(options);
  setup.seedCurrentEditTurn();
  setup.llmStreamClient.scriptResult({ text: readEditFixture('hero-dark-edit-reply.xml') });
  return setup;
}

function eventsOfType<TType extends ProjectStreamEvent['type']>(
  events: ProjectStreamEvent[],
  type: TType
): Extract<ProjectStreamEvent, { type: TType }>[] {
  return events.filter(
    (event): event is Extract<ProjectStreamEvent, { type: TType }> => event.type === type
  );
}

function sectionOfUserMessage(userMessage: string, heading: string, nextHeading: string): string {
  const start = userMessage.indexOf(heading);
  const end = userMessage.indexOf(nextHeading, start + heading.length);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return userMessage.slice(start + heading.length, end);
}

function lastUserMessageOfFirstRequest(
  setup: Awaited<ReturnType<typeof createEditJobTestSetup>>
): string {
  const request = setup.llmStreamClient.requests[0];
  expect(request).toBeDefined();
  return request!.messages.at(-1)!.content;
}

async function expectTurnFailed(
  setup: Awaited<ReturnType<typeof createEditJobTestSetup>>,
  reason: TurnFailureReason,
  message?: string
) {
  const turn = setup.turn(EDIT_TURN_ID);
  expect(turn?.status).toBe('failed');
  expect(turn?.failureReason).toBe(reason);
  if (message !== undefined) expect(turn?.errorMessage).toBe(message);
  const failedEvents = eventsOfType(setup.projectEvents(), 'turn_failed');
  expect(failedEvents).toHaveLength(1);
  expect(failedEvents[0]).toMatchObject({ projectId: PROJECT_ID, turnId: EDIT_TURN_ID, reason });
  expect(setup.headRevisionId()).toBe(BASE_REVISION_ID);
  expect(setup.previewJobQueue.enqueuedJobs).toEqual([]);
}

describe('edit turn job processor — successful edit', () => {
  // TP17 (R1, R11, R13)
  test('TP17 commits revision 2 on top of revision 1, completes the turn with the model summary and enqueues the preview', async () => {
    const setup = await createSuccessfulEditSetup();

    await setup.runEdit();

    expect(setup.headRevisionId()).toBe('rev_2');
    const newFiles = await setup.revisionStore.loadRevisionFiles({
      projectId: PROJECT_ID,
      revisionId: 'rev_2',
    });
    const heroAfter = newFiles.find((file) => file.path === HERO_PATH)?.content ?? '';
    expect(heroAfter).toContain("cn('relative px-6 py-24 bg-slate-900 text-white')");
    expect(heroAfter).toContain("import { HeroOverlay } from './hero-overlay';");
    expect(newFiles.some((file) => file.path === HERO_OVERLAY_PATH)).toBe(true);

    expect(setup.turn(EDIT_TURN_ID)).toMatchObject({
      status: 'completed',
      resultRevisionId: 'rev_2',
      assistantSummary: HERO_DARK_SUMMARY,
      turnXmlKey: TRANSCRIPT_KEY,
    });

    const transcriptXml = setup.revisionStore.savedTurnTranscripts.get(TRANSCRIPT_KEY);
    expect(transcriptXml).toBeDefined();
    const transcript = JSON.parse(
      transcriptXml!.replace('<turnTranscript>', '').replace('</turnTranscript>', '')
    ) as { contextFilePaths: string[]; editOutcomes: Array<{ path: string; status: string }> };
    expect(transcript).toMatchObject({
      turnId: EDIT_TURN_ID,
      threadId: THREAD_ID,
      kind: 'edit',
      baseRevisionId: BASE_REVISION_ID,
      resultRevisionId: 'rev_2',
      userMessage: EDIT_USER_MESSAGE,
      rawModelOutput: readEditFixture('hero-dark-edit-reply.xml'),
      summary: HERO_DARK_SUMMARY,
    });
    expect(transcript.contextFilePaths).toContain(HERO_PATH);
    expect(
      transcript.editOutcomes.map((outcome: { path: string; status: string }) => [
        outcome.path,
        outcome.status,
      ])
    ).toEqual(
      expect.arrayContaining([
        [HERO_PATH, 'applied'],
        [INDEX_CSS_PATH, 'applied'],
        [HERO_OVERLAY_PATH, 'applied'],
      ])
    );

    expect(setup.previewJobQueue.enqueuedJobs).toHaveLength(1);
    expect(setup.previewJobQueue.enqueuedJobs[0]).toMatchObject({
      jobId: buildPreviewEnsureJobId(PROJECT_ID, 'rev_2'),
      deduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
      payload: {
        kind: 'preview.ensure',
        projectId: PROJECT_ID,
        userId: USER_ID,
        revisionId: 'rev_2',
        triggeredByTurnId: EDIT_TURN_ID,
        reason: 'revision_committed',
      },
    });
  });

  // TP18 (R7, R11, R13)
  test('TP18 publishes turn_started, ordered llm_delta events, one edit_applied per changed path, revision_committed and turn_completed', async () => {
    const setup = await createSuccessfulEditSetup({ deltaSize: 32 });

    await setup.runEdit();

    const events = setup.projectEvents();
    expect(events.filter((event) => event.type !== 'llm_delta').map((event) => event.type)).toEqual(
      [
        'turn_started',
        'edit_applied',
        'edit_applied',
        'edit_applied',
        'revision_committed',
        'turn_completed',
      ]
    );
    expect(eventsOfType(events, 'turn_started')[0]).toMatchObject({
      projectId: PROJECT_ID,
      turnId: EDIT_TURN_ID,
      kind: 'edit',
    });

    const deltas = eventsOfType(events, 'llm_delta');
    expect(deltas.length).toBeGreaterThan(1);
    expect(deltas.map((delta) => delta.delta).join('')).toBe(
      readEditFixture('hero-dark-edit-reply.xml')
    );
    deltas.forEach((delta, index) => {
      if (index > 0) expect(delta.chunkIndex).toBeGreaterThan(deltas[index - 1]!.chunkIndex);
      expect(delta.turnId).toBe(EDIT_TURN_ID);
    });

    expect(
      eventsOfType(events, 'edit_applied')
        .map((event) => [event.path, event.strategy])
        .sort()
    ).toEqual([
      [HERO_OVERLAY_PATH, 'create'],
      [HERO_PATH, 'exact'],
      [INDEX_CSS_PATH, 'exact'],
    ]);
    expect(eventsOfType(events, 'revision_committed')[0]).toMatchObject({
      projectId: PROJECT_ID,
      turnId: EDIT_TURN_ID,
      revisionId: 'rev_2',
      revisionNumber: 2,
      source: 'edit',
      changedPaths: [HERO_OVERLAY_PATH, HERO_PATH, INDEX_CSS_PATH],
    });
    expect(eventsOfType(events, 'turn_completed')[0]).toMatchObject({
      projectId: PROJECT_ID,
      turnId: EDIT_TURN_ID,
      revisionId: 'rev_2',
      summary: HERO_DARK_SUMMARY,
    });
  });

  // TP19 (R5, R6)
  test('TP19 the main request uses the edit purpose, prompt, model and boundary, shows the hero in full and the history without the current turn', async () => {
    const setup = await createSuccessfulEditSetup();

    await setup.runEdit();

    const request = setup.llmStreamClient.requests[0];
    expect(request).toMatchObject({
      purpose: 'edit',
      promptVersion: 'edit@1',
      model: TEST_EDIT_MODEL,
      fallbackModel: TEST_FALLBACK_MODEL,
      temperature: TEST_TEMPERATURE,
      continuationBoundaryTag: '</edit>',
      turnId: EDIT_TURN_ID,
      codeGenerationId: null,
      maxOutputTokens: null,
    });
    expect(request?.messages[0]).toEqual({ role: 'system', content: EDIT_SYSTEM_PROMPT });

    const userMessage = lastUserMessageOfFirstRequest(setup);
    const heroBefore = setup.baseFiles.find((file) => file.path === HERO_PATH)!.content;
    expect(userMessage).toContain(heroBefore);
    const history = sectionOfUserMessage(userMessage, '## Recent conversation', '## Request');
    expect(history).toContain('Build a landing page for a pet adoption shelter');
    expect(history).not.toContain(EDIT_USER_MESSAGE);
    expect(userMessage.slice(userMessage.indexOf('## Request'))).toContain(EDIT_USER_MESSAGE);
  });
});

describe('edit turn job processor — replays and conflicts', () => {
  // TP20 (R2)
  test('TP20 a finished turn is skipped without any model call or event', async () => {
    const setup = await createEditJobTestSetup({ currentTurnStatus: 'completed' });
    setup.seedCurrentEditTurn();

    await expect(setup.runEdit()).resolves.toBeUndefined();

    expect(setup.llmStreamClient.requests).toHaveLength(0);
    expect(setup.projectEvents()).toEqual([]);
    expect(setup.turn(EDIT_TURN_ID)?.status).toBe('completed');
    expect(setup.headRevisionId()).toBe(BASE_REVISION_ID);
  });

  test('TP20 a missing turn throws PermanentJobFailure', async () => {
    const setup = await createEditJobTestSetup({ currentTurnStatus: 'missing' });
    setup.seedCurrentEditTurn();

    await expect(setup.runEdit()).rejects.toBeInstanceOf(PermanentJobFailure);
    expect(setup.llmStreamClient.requests).toHaveLength(0);
  });

  // TP20 (R1, R2, E13)
  test('TP20 a running turn whose revision was already committed completes with that first revision', async () => {
    const setup = await createSuccessfulEditSetup({ currentTurnStatus: 'running' });
    const firstCommit = await setup.revisionStore.commitRevision({
      projectId: PROJECT_ID,
      turnId: EDIT_TURN_ID,
      parentRevisionId: BASE_REVISION_ID,
      source: 'edit',
      techStack: 'reactjs',
      title: 'First attempt',
      files: setup.baseFiles.map((file) =>
        file.path === INDEX_CSS_PATH ? { ...file, content: `${file.content}/* first */\n` } : file
      ),
    });

    await setup.runEdit();

    expect(firstCommit.revisionId).toBe('rev_2');
    expect(setup.turn(EDIT_TURN_ID)).toMatchObject({
      status: 'completed',
      resultRevisionId: 'rev_2',
    });
    expect(setup.headRevisionId()).toBe('rev_2');
  });

  // TP30 (R2, R3, E13) — HEAD already moved to the turn's own revision, as spec 03 does on commit
  test('TP30 a re-delivered turn whose own commit already moved HEAD completes instead of failing with conflict', async () => {
    const setup = await createSuccessfulEditSetup({ currentTurnStatus: 'running' });
    await setup.revisionStore.commitRevision({
      projectId: PROJECT_ID,
      turnId: EDIT_TURN_ID,
      parentRevisionId: BASE_REVISION_ID,
      source: 'edit',
      techStack: 'reactjs',
      title: 'First attempt',
      files: setup.baseFiles.map((file) =>
        file.path === INDEX_CSS_PATH ? { ...file, content: `${file.content}/* first */\n` } : file
      ),
    });
    setup.setProjectHead('rev_2');

    await setup.runEdit();

    expect(setup.turn(EDIT_TURN_ID)).toMatchObject({
      status: 'completed',
      resultRevisionId: 'rev_2',
      failureReason: null,
    });
    expect(eventsOfType(setup.projectEvents(), 'turn_failed')).toEqual([]);
  });

  // TP21 (R3, E12)
  test('TP21 a HEAD that moved past the base revision fails the turn with conflict and makes no model call', async () => {
    const setup = await createEditJobTestSetup();
    setup.seedCurrentEditTurn();
    await setup.revisionStore.commitRevision({
      projectId: PROJECT_ID,
      turnId: 'turn-someone-else',
      parentRevisionId: BASE_REVISION_ID,
      source: 'edit',
      techStack: 'reactjs',
      title: 'Another change',
      files: setup.baseFiles.map((file) =>
        file.path === FOOTER_PATH ? { ...file, content: `${file.content}// other\n` } : file
      ),
    });
    setup.setProjectHead('rev_2');

    await expect(setup.runEdit()).resolves.toBeUndefined();

    expect(setup.llmStreamClient.requests).toHaveLength(0);
    const turn = setup.turn(EDIT_TURN_ID);
    expect(turn).toMatchObject({
      status: 'failed',
      failureReason: 'conflict',
      errorMessage: 'The project changed while this request was waiting.',
    });
    expect(eventsOfType(setup.projectEvents(), 'turn_failed')[0]).toMatchObject({
      reason: 'conflict',
      message: 'The project changed while this request was waiting.',
    });
    expect(setup.previewJobQueue.enqueuedJobs).toEqual([]);
  });
});

describe('edit turn job processor — failures', () => {
  // TP22 (R8)
  test('TP22 a reply with no edit fails with no_changes and publishes parser problems as warnings', async () => {
    const setup = await createEditJobTestSetup();
    setup.seedCurrentEditTurn();
    setup.llmStreamClient.scriptResult({ text: readEditFixture('no-edits-reply.xml') });

    await expect(setup.runEdit()).resolves.toBeUndefined();

    await expectTurnFailed(setup, 'no_changes', 'The model did not propose any change.');
    expect(eventsOfType(setup.projectEvents(), 'stage_log')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          projectId: PROJECT_ID,
          turnId: EDIT_TURN_ID,
          stage: 'edits.parse.problem',
          level: 'warn',
          message:
            'Unknown edit operation "move" for src/components/hero.tsx; the edit was ignored.',
        }),
      ])
    );
  });

  // TP23 (R10, E7)
  test('TP23 one of two files failing after its fallbacks fails the turn, commits nothing and reports only that file', async () => {
    const setup = await createEditJobTestSetup();
    setup.seedCurrentEditTurn();
    setup.llmStreamClient
      .scriptResult({
        text: buildPatchReplyXml({
          summary: 'Darker hero and a new footer line.',
          patches: [
            {
              path: HERO_PATH,
              blocks: [
                { search: "cn('px-6 py-24 bg-white')", replace: "cn('px-6 py-24 bg-black')" },
              ],
            },
            {
              path: FOOTER_PATH,
              blocks: [{ search: 'TEXT THAT IS NOT IN THE FOOTER', replace: 'x' }],
            },
          ],
        }),
      })
      .scriptResult({ text: readEditFixture('no-edits-reply.xml') })
      .scriptResult({ text: readEditFixture('no-edits-reply.xml') });

    await expect(setup.runEdit()).resolves.toBeUndefined();

    await expectTurnFailed(
      setup,
      'edit_apply_failed',
      `These files could not be changed: ${FOOTER_PATH}.`
    );
    const events = setup.projectEvents();
    expect(eventsOfType(events, 'edit_failed').map((event) => event.path)).toEqual([FOOTER_PATH]);
    expect(eventsOfType(events, 'edit_applied')).toEqual([]);
    expect(eventsOfType(events, 'revision_committed')).toEqual([]);
  });

  // TP24 (R12, E11)
  test('TP24 edits whose REPLACE equals their SEARCH fail with no_changes and commit nothing', async () => {
    const setup = await createEditJobTestSetup();
    setup.seedCurrentEditTurn();
    const unchangedLine = "cn('px-6 py-24 bg-white')";
    setup.llmStreamClient.scriptResult({
      text: buildPatchReplyXml({
        summary: 'Kept the hero as it is.',
        patches: [{ path: HERO_PATH, blocks: [{ search: unchangedLine, replace: unchangedLine }] }],
      }),
    });

    await expect(setup.runEdit()).resolves.toBeUndefined();

    await expectTurnFailed(setup, 'no_changes', 'The proposed edits did not change any file.');
  });

  // TP25 (R15)
  const modelFailures: {
    llmReason: LlmFailureReason;
    llmMessage: string;
    turnReason: TurnFailureReason;
    turnMessage: string;
  }[] = [
    {
      llmReason: 'idle_timeout',
      llmMessage: 'No text for 60 seconds.',
      turnReason: 'llm_timeout',
      turnMessage: 'The model took too long to answer. Please try again.',
    },
    {
      llmReason: 'total_timeout',
      llmMessage: 'The call ran longer than 10 minutes.',
      turnReason: 'llm_timeout',
      turnMessage: 'The model took too long to answer. Please try again.',
    },
    {
      llmReason: 'truncated',
      llmMessage: 'The reply hit the length limit.',
      turnReason: 'llm_truncated',
      turnMessage: 'The model reply was cut off. Try a smaller request.',
    },
    {
      llmReason: 'provider_error',
      llmMessage: 'OpenRouter returned 502',
      turnReason: 'llm_provider_error',
      turnMessage: MODEL_PROVIDER_FAILED_MESSAGE,
    },
  ];
  for (const failure of modelFailures) {
    test(`TP25 a model ${failure.llmReason} fails the turn with ${failure.turnReason} without throwing`, async () => {
      const setup = await createEditJobTestSetup();
      setup.seedCurrentEditTurn();
      setup.llmStreamClient.scriptError(
        new LlmCallFailedError(failure.llmReason, failure.llmMessage)
      );

      await expect(setup.runEdit()).resolves.toBeUndefined();

      await expectTurnFailed(setup, failure.turnReason, failure.turnMessage);
    });
  }

  test('TP25 a commit RevisionConflictError fails the turn with conflict without throwing', async () => {
    const setup = await createSuccessfulEditSetup();
    setup.revisionStore.failNextCommitWith(new RevisionConflictError('HEAD moved during commit.'));

    await expect(setup.runEdit()).resolves.toBeUndefined();

    await expectTurnFailed(
      setup,
      'conflict',
      'The project changed while this request was waiting.'
    );
  });

  test('TP25 an unexpected revision store error is rethrown so the queue retries the job', async () => {
    const setup = await createSuccessfulEditSetup();
    setup.revisionStore.failNextCommitWith(new Error('connection refused'));

    await expect(setup.runEdit()).rejects.toThrow('connection refused');

    expect(setup.turn(EDIT_TURN_ID)?.status).toBe('running');
    expect(eventsOfType(setup.projectEvents(), 'turn_failed')).toEqual([]);
  });

  // TP33 (R12, R15)
  test('TP33 a commit that reports an empty revision fails the turn with no_changes without throwing', async () => {
    const setup = await createSuccessfulEditSetup();
    setup.revisionStore.failNextCommitWith(
      new EmptyRevisionError('The change to project project-1 modifies no file.')
    );

    await expect(setup.runEdit()).resolves.toBeUndefined();

    await expectTurnFailed(setup, 'no_changes');
  });
});

describe('edit turn job processor — after the commit', () => {
  // TP26 (R13)
  test('TP26 a transcript save failure is not fatal: the turn completes with turnXmlKey null', async () => {
    const setup = await createSuccessfulEditSetup();
    setup.revisionStore.saveTurnTranscriptXml = async () => {
      throw new Error('S3 is unavailable.');
    };

    await expect(setup.runEdit()).resolves.toBeUndefined();

    expect(setup.turn(EDIT_TURN_ID)).toMatchObject({
      status: 'completed',
      resultRevisionId: 'rev_2',
      turnXmlKey: null,
    });
    expect(eventsOfType(setup.projectEvents(), 'turn_completed')).toHaveLength(1);
  });

  // TP27 (R16, E17)
  test('TP27 a preview enqueue that throws still completes the turn', async () => {
    const setup = await createSuccessfulEditSetup();
    setup.previewJobQueue.failEveryEnqueue();

    await expect(setup.runEdit()).resolves.toBeUndefined();

    expect(setup.turn(EDIT_TURN_ID)).toMatchObject({
      status: 'completed',
      resultRevisionId: 'rev_2',
    });
    expect(setup.previewJobQueue.enqueuedJobs).toEqual([]);
    expect(eventsOfType(setup.projectEvents(), 'turn_completed')).toHaveLength(1);
  });
});

describe('edit turn job processor — edge cases', () => {
  // TP31 (R6)
  test('TP31 with 8 earlier turns and a limit of 6 the history holds exactly turns 3 to 8, oldest first', async () => {
    const setup = await createSuccessfulEditSetup({ editThreadHistoryTurns: 6 });
    setup.seedEarlierEditTurns(8);

    await setup.runEdit();

    const history = sectionOfUserMessage(
      lastUserMessageOfFirstRequest(setup),
      '## Recent conversation',
      '## Request'
    );
    const historyLines = history.split('\n').filter((line) => line.startsWith('#'));
    expect(historyLines).toHaveLength(6);
    expect(
      historyLines.map((line) => line.match(/Earlier request number (\d+)/)?.[1] ?? 'other')
    ).toEqual(['3', '4', '5', '6', '7', '8']);
    expect(history).not.toContain(EDIT_USER_MESSAGE);
  });

  test('TP31 with a history limit of 0 the request says "No earlier changes."', async () => {
    const setup = await createSuccessfulEditSetup({ editThreadHistoryTurns: 0 });
    setup.seedEarlierEditTurns(3);

    await setup.runEdit();

    const history = sectionOfUserMessage(
      lastUserMessageOfFirstRequest(setup),
      '## Recent conversation',
      '## Request'
    );
    expect(history.trim()).toBe('No earlier changes.');
  });

  // TP34 (R11, R12)
  test('TP34 when one file’s edit changes nothing and another’s does, only the changed path gets edit_applied', async () => {
    const setup = await createEditJobTestSetup();
    setup.seedCurrentEditTurn();
    const unchangedLine = "cn('px-6 py-24 bg-white')";
    setup.llmStreamClient.scriptResult({
      text: buildPatchReplyXml({
        summary: 'Darker background colour.',
        patches: [
          { path: HERO_PATH, blocks: [{ search: unchangedLine, replace: unchangedLine }] },
          {
            path: INDEX_CSS_PATH,
            blocks: [{ search: '  --background: #ffffff;', replace: '  --background: #0f172a;' }],
          },
        ],
      }),
    });

    await setup.runEdit();

    const events = setup.projectEvents();
    expect(eventsOfType(events, 'edit_applied').map((event) => event.path)).toEqual([
      INDEX_CSS_PATH,
    ]);
    expect(eventsOfType(events, 'revision_committed')[0]?.changedPaths).toEqual([INDEX_CSS_PATH]);
    expect(setup.turn(EDIT_TURN_ID)?.status).toBe('completed');
  });

  // TP35 (R9, R11) — processor side
  test('TP35 two edit blocks for one path both apply and produce a single edit_applied', async () => {
    const setup = await createEditJobTestSetup();
    setup.seedCurrentEditTurn();
    setup.llmStreamClient.scriptResult({
      text: buildPatchReplyXml({
        summary: 'Added a divider and a thank-you line.',
        patches: [
          {
            path: 'src/App.tsx',
            blocks: [{ search: '      <Hero />', replace: '      <Hero />\n      <hr />' }],
          },
          {
            path: 'src/App.tsx',
            blocks: [
              { search: '      <Footer />', replace: '      <Footer />\n      <p>Thanks</p>' },
            ],
          },
        ],
      }),
    });

    await setup.runEdit();

    expect(eventsOfType(setup.projectEvents(), 'edit_applied').map((event) => event.path)).toEqual([
      'src/App.tsx',
    ]);
    const committedFiles = await setup.revisionStore.loadRevisionFiles({
      projectId: PROJECT_ID,
      revisionId: 'rev_2',
    });
    const app = committedFiles.find((file) => file.path === 'src/App.tsx')?.content ?? '';
    expect(app).toContain('<hr />');
    expect(app).toContain('<p>Thanks</p>');
  });

  // TP36 (R7)
  test('TP36 fallback calls publish no llm_delta and chunk indexes keep increasing', async () => {
    const setup = await createEditJobTestSetup({ deltaSize: 16 });
    setup.seedCurrentEditTurn();
    const mainReply = readEditFixture('ambiguous-search-reply.xml');
    setup.llmStreamClient
      .scriptResult({ text: mainReply })
      .scriptResult({ text: readEditFixture('self-correct-reply.xml') });

    await setup.runEdit();

    expect(setup.llmStreamClient.requests).toHaveLength(2);
    const deltas = eventsOfType(setup.projectEvents(), 'llm_delta');
    expect(deltas).toHaveLength(Math.ceil(mainReply.length / 16));
    expect(deltas.map((delta) => delta.delta).join('')).toBe(mainReply);
    deltas.forEach((delta, index) => {
      if (index > 0) expect(delta.chunkIndex).toBeGreaterThan(deltas[index - 1]!.chunkIndex);
    });
    expect(setup.turn(EDIT_TURN_ID)?.status).toBe('completed');
  });
});

describe('edit turn job processor — a turn the stale reaper failed meanwhile', () => {
  /** The reaper fails the running turn while the model is still answering. */
  function reapTurnDuringTheModelCall(setup: Awaited<ReturnType<typeof createEditJobTestSetup>>) {
    const streamChatCompletion = setup.llmStreamClient.streamChatCompletion.bind(
      setup.llmStreamClient
    );
    setup.llmStreamClient.streamChatCompletion = async (...args) => {
      await setup.turnRepository.markTurnAsFailed({
        turnId: EDIT_TURN_ID,
        reason: 'internal_error',
        message: 'The turn stopped responding.',
      });
      return streamChatCompletion(...args);
    };
  }

  test('a model failure publishes no second turn_failed and keeps the reaper outcome', async () => {
    const setup = await createEditJobTestSetup();
    setup.seedCurrentEditTurn();
    setup.llmStreamClient.scriptError(new LlmCallFailedError('idle_timeout', 'No text.'));
    reapTurnDuringTheModelCall(setup);

    await setup.runEdit();

    expect(setup.turn(EDIT_TURN_ID)).toMatchObject({
      status: 'failed',
      failureReason: 'internal_error',
    });
    expect(eventsOfType(setup.projectEvents(), 'turn_failed')).toEqual([]);
  });

  test('a commit still publishes the revision and asks for its preview, but not turn_completed', async () => {
    const setup = await createSuccessfulEditSetup();
    reapTurnDuringTheModelCall(setup);

    await setup.runEdit();

    expect(setup.headRevisionId()).toBe('rev_2');
    expect(setup.turn(EDIT_TURN_ID)?.status).toBe('failed');
    expect(eventsOfType(setup.projectEvents(), 'revision_committed')).toHaveLength(1);
    expect(eventsOfType(setup.projectEvents(), 'turn_completed')).toEqual([]);
    expect(setup.previewJobQueue.enqueuedJobs.map((job) => job.payload.kind)).toEqual([
      'preview.ensure',
    ]);
  });
});
