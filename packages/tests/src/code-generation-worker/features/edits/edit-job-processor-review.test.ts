/**
 * Review 07 findings for the edit processor: F1 (re-delivery after the commit must not call the
 * model again), F2 (TP35 against spec 04's per-edit outcomes) and F4 (pipeline stage_log events).
 */
/**
 * Review 07 findings for the edit processor: F1 (re-delivery after the commit must not call the
 * model again), F2 (TP35 against spec 04's per-edit outcomes) and F4 (pipeline stage_log events).
 */
import { describe, expect, test } from 'bun:test';
import { EditApplyPipeline } from 'code-generation-worker/src/features/edits/edit-apply-pipeline.ts';
import { LlmCallFailedError } from 'code-generation-worker/src/features/llm/llm-types.ts';

import { buildPreviewEnsureJobId } from '@repo/utils/constants';

import { FakeLlmStreamClient } from '../../testing/fake-llm-stream-client';

import {
  BASE_REVISION_ID,
  EDIT_TURN_ID,
  PROJECT_ID,
  TEST_EDIT_MODEL,
  TEST_FALLBACK_MODEL,
  createEditJobTestSetup,
  readEditFixture,
} from './__test-helpers__/edit-test-setup';
import { buildPatchReplyXml, parseFixtureEditsXml } from './__test-helpers__/fixture-edits-parser';
import { applyEachEditWithExactMatchOnly } from './__test-helpers__/per-edit-exact-match-edit-applier';

import type { ProjectStreamEvent } from '@repo/shared-types';

const INDEX_CSS_PATH = 'src/index.css';
const FOOTER_PATH = 'src/components/footer.tsx';
const FEATURES_PATH = 'src/components/features.tsx';

function eventsOfType<TType extends ProjectStreamEvent['type']>(
  events: ProjectStreamEvent[],
  type: TType
): Extract<ProjectStreamEvent, { type: TType }>[] {
  return events.filter(
    (event): event is Extract<ProjectStreamEvent, { type: TType }> => event.type === type
  );
}

/** A running edit turn (re-delivered job) whose first attempt already committed rev_2 and moved HEAD. */
async function createRedeliveredAfterCommitSetup() {
  const setup = await createEditJobTestSetup({ currentTurnStatus: 'running' });
  setup.seedCurrentEditTurn();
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
  return setup;
}

function createPerEditPipeline(llmStreamClient: FakeLlmStreamClient) {
  return new EditApplyPipeline({
    applyEdits: applyEachEditWithExactMatchOnly,
    parseEdits: parseFixtureEditsXml,
    llmStreamClient,
    fuzzyMinimumSimilarity: 0.9,
    model: TEST_EDIT_MODEL,
    fallbackModel: TEST_FALLBACK_MODEL,
    temperature: 0.2,
  });
}

describe('edit processor review fixes', () => {
  // F1 (E13, R1, R2)
  test('a re-delivered turn that already committed completes with its revision even when the model would now time out', async () => {
    const setup = await createRedeliveredAfterCommitSetup();
    setup.llmStreamClient.scriptError(
      new LlmCallFailedError('idle_timeout', 'No text for 60 seconds.')
    );

    await expect(setup.runEdit()).resolves.toBeUndefined();

    expect(setup.llmStreamClient.requests).toHaveLength(0);
    expect(setup.turn(EDIT_TURN_ID)).toMatchObject({
      status: 'completed',
      resultRevisionId: 'rev_2',
      failureReason: null,
    });
    const events = setup.projectEvents();
    expect(eventsOfType(events, 'turn_failed')).toEqual([]);
    expect(eventsOfType(events, 'llm_delta')).toEqual([]);
    expect(eventsOfType(events, 'edit_applied')).toEqual([]);
    expect(eventsOfType(events, 'revision_committed')).toEqual([
      expect.objectContaining({ revisionId: 'rev_2', changedPaths: [INDEX_CSS_PATH] }),
    ]);
    expect(eventsOfType(events, 'turn_completed')).toEqual([
      expect.objectContaining({ turnId: EDIT_TURN_ID, revisionId: 'rev_2' }),
    ]);
    expect(setup.previewJobQueue.enqueuedJobs.map((job) => job.jobId)).toEqual([
      buildPreviewEnsureJobId(PROJECT_ID, 'rev_2'),
    ]);
    expect(setup.headRevisionId()).toBe('rev_2');
  });

  test('a re-delivered turn that already committed completes even when the new reply would hold no edit', async () => {
    const setup = await createRedeliveredAfterCommitSetup();
    setup.llmStreamClient.scriptResult({ text: readEditFixture('no-edits-reply.xml') });

    await setup.runEdit();

    expect(setup.llmStreamClient.requests).toHaveLength(0);
    expect(setup.turn(EDIT_TURN_ID)).toMatchObject({
      status: 'completed',
      resultRevisionId: 'rev_2',
    });
  });

  test('a re-delivered turn that never committed while HEAD moved fails with conflict and makes no model call', async () => {
    const setup = await createEditJobTestSetup({ currentTurnStatus: 'running' });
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
    setup.llmStreamClient.scriptResult({ text: readEditFixture('hero-dark-edit-reply.xml') });

    await setup.runEdit();

    expect(setup.llmStreamClient.requests).toHaveLength(0);
    expect(setup.turn(EDIT_TURN_ID)).toMatchObject({ status: 'failed', failureReason: 'conflict' });
  });

  test('a re-delivered turn that never committed runs the normal edit path', async () => {
    const setup = await createEditJobTestSetup({ currentTurnStatus: 'running' });
    setup.seedCurrentEditTurn();
    setup.llmStreamClient.scriptResult({ text: readEditFixture('hero-dark-edit-reply.xml') });

    await setup.runEdit();

    expect(setup.llmStreamClient.requests).toHaveLength(1);
    expect(setup.turn(EDIT_TURN_ID)).toMatchObject({
      status: 'completed',
      resultRevisionId: 'rev_2',
    });
  });

  // F2 (TP35 against spec 04's per-edit outcomes)
  test('two edit blocks for one path both apply and produce a single edit_applied with the per-edit engine', async () => {
    const llmStreamClient = new FakeLlmStreamClient(64);
    const perEdit = await createEditJobTestSetup({
      overrides: { llmStreamClient, applyPipeline: createPerEditPipeline(llmStreamClient) },
    });
    perEdit.seedCurrentEditTurn();
    llmStreamClient.scriptResult({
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

    await perEdit.runEdit();

    expect(perEdit.turn(EDIT_TURN_ID)?.status).toBe('completed');
    expect(
      eventsOfType(perEdit.projectEvents(), 'edit_applied').map((event) => event.path)
    ).toEqual(['src/App.tsx']);
  });

  // F4 (Events table: edits.fallback.self_correct / edits.fallback.file_rewrite)
  test('the self-correct and file-rewrite fallbacks each publish an info stage_log naming the file', async () => {
    const setup = await createEditJobTestSetup();
    setup.seedCurrentEditTurn();
    setup.llmStreamClient
      .scriptResult({ text: readEditFixture('ambiguous-search-reply.xml') })
      .scriptResult({ text: readEditFixture('no-edits-reply.xml') })
      .scriptResult({ text: readEditFixture('file-rewrite-reply.xml') });

    await setup.runEdit();

    expect(setup.turn(EDIT_TURN_ID)?.status).toBe('completed');
    const fallbackLogs = eventsOfType(setup.projectEvents(), 'stage_log').filter((event) =>
      event.stage.startsWith('edits.fallback.')
    );
    expect(fallbackLogs).toEqual([
      expect.objectContaining({
        stage: 'edits.fallback.self_correct',
        level: 'info',
        message: `Retrying the edit for ${FEATURES_PATH}.`,
      }),
      expect.objectContaining({
        stage: 'edits.fallback.file_rewrite',
        level: 'info',
        message: `Retrying the edit for ${FEATURES_PATH}.`,
      }),
    ]);
  });

  // F4 (Events table: edits.delete.already_missing)
  test('deleting a file that is already missing publishes an info stage_log and the turn still completes', async () => {
    const setup = await createEditJobTestSetup();
    setup.seedCurrentEditTurn();
    const missingPath = 'src/components/old-banner.tsx';
    setup.llmStreamClient.scriptResult({
      text: [
        '<edits base="rev_1">',
        '  <summary><![CDATA[Removed the old banner and tweaked the footer.]]></summary>',
        `  <edit path="${missingPath}" op="delete"><![CDATA[]]></edit>`,
        `  <edit path="${FOOTER_PATH}" op="patch"><![CDATA[`,
        '<<<<<<< SEARCH',
        'Pet Shelter</footer>',
        '=======',
        'Pet Shelter ©</footer>',
        '>>>>>>> REPLACE',
        ']]></edit>',
        '</edits>',
      ].join('\n'),
    });

    await setup.runEdit();

    expect(setup.turn(EDIT_TURN_ID)?.status).toBe('completed');
    expect(
      eventsOfType(setup.projectEvents(), 'stage_log').filter(
        (event) => event.stage === 'edits.delete.already_missing'
      )
    ).toEqual([
      expect.objectContaining({
        stage: 'edits.delete.already_missing',
        level: 'info',
        message: `${missingPath} was already missing, so there was nothing to delete.`,
      }),
    ]);
  });
});
