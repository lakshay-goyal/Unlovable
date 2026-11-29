import { describe, expect, test } from 'bun:test';
import { REPAIR_SYSTEM_PROMPT } from 'code-generation-worker/src/features/edits/edit-prompts.ts';
import { LlmCallFailedError } from 'code-generation-worker/src/features/llm/llm-types.ts';

import { buildPreviewEnsureJobId } from '@repo/service-integrations/constants';

import {
  BASE_REVISION_ID,
  EDIT_USER_MESSAGE,
  PROJECT_ID,
  REPAIR_TURN_ID,
  TEST_EDIT_MODEL,
  createEditJobTestSetup,
  readEditFixture,
} from './__test-helpers__/edit-test-setup';

import type { ProjectStreamEvent } from '@repo/shared-types';

const HERO_PATH = 'src/components/hero.tsx';
const REPAIR_SUMMARY = 'Removed the stray closing brace in the hero.';

function eventsOfType<TType extends ProjectStreamEvent['type']>(
  events: ProjectStreamEvent[],
  type: TType
): Extract<ProjectStreamEvent, { type: TType }>[] {
  return events.filter(
    (event): event is Extract<ProjectStreamEvent, { type: TType }> => event.type === type
  );
}

describe('repair turn job processor', () => {
  // TP28 (R14)
  test('TP28 a repair puts the file named in the error first, uses the repair prompt, commits as repair and enqueues the preview for the repair turn', async () => {
    const setup = await createEditJobTestSetup();
    setup.seedRepairTurns();
    setup.llmStreamClient.scriptResult({ text: readEditFixture('repair-reply.xml') });

    await expect(setup.runRepair()).resolves.toBeUndefined();

    const request = setup.llmStreamClient.requests[0];
    expect(request).toMatchObject({
      purpose: 'repair',
      promptVersion: 'repair@1',
      model: TEST_EDIT_MODEL,
      continuationBoundaryTag: '</edit>',
      turnId: REPAIR_TURN_ID,
      codeGenerationId: null,
    });
    expect(request?.messages[0]).toEqual({ role: 'system', content: REPAIR_SYSTEM_PROMPT });
    const userMessage = request!.messages.at(-1)!.content;
    const firstFileHeader = userMessage.match(/--- file: (\S+) ---/)?.[1];
    expect(firstFileHeader).toBe(HERO_PATH);
    const causeIndex = userMessage.indexOf('## The change that caused the error');
    expect(causeIndex).toBeGreaterThan(-1);
    expect(userMessage.indexOf(EDIT_USER_MESSAGE, causeIndex)).toBeGreaterThan(causeIndex);
    expect(userMessage).toContain('## Error output');

    expect(setup.headRevisionId()).toBe('rev_2');
    expect(setup.turn(REPAIR_TURN_ID)).toMatchObject({
      status: 'completed',
      resultRevisionId: 'rev_2',
      assistantSummary: REPAIR_SUMMARY,
    });

    const events = setup.projectEvents();
    expect(eventsOfType(events, 'turn_started')[0]).toMatchObject({
      turnId: REPAIR_TURN_ID,
      kind: 'repair',
    });
    expect(eventsOfType(events, 'revision_committed')[0]).toMatchObject({
      turnId: REPAIR_TURN_ID,
      revisionId: 'rev_2',
      source: 'repair',
      changedPaths: [HERO_PATH],
    });
    expect(eventsOfType(events, 'turn_completed')[0]).toMatchObject({
      turnId: REPAIR_TURN_ID,
      revisionId: 'rev_2',
      summary: REPAIR_SUMMARY,
    });

    expect(setup.previewJobQueue.enqueuedJobs).toHaveLength(1);
    expect(setup.previewJobQueue.enqueuedJobs[0]).toMatchObject({
      jobId: buildPreviewEnsureJobId(PROJECT_ID, 'rev_2'),
      payload: {
        kind: 'preview.ensure',
        revisionId: 'rev_2',
        triggeredByTurnId: REPAIR_TURN_ID,
        reason: 'revision_committed',
      },
    });
  });

  // TP29 (R14, R15)
  test('TP29 a repair whose model call times out fails the repair turn with llm_timeout and publishes turn_failed', async () => {
    const setup = await createEditJobTestSetup();
    setup.seedRepairTurns();
    setup.llmStreamClient.scriptError(
      new LlmCallFailedError('idle_timeout', 'No text for 60 seconds.')
    );

    await expect(setup.runRepair()).resolves.toBeUndefined();

    expect(setup.turn(REPAIR_TURN_ID)).toMatchObject({
      status: 'failed',
      failureReason: 'llm_timeout',
      errorMessage: 'The model took too long to answer. Please try again.',
    });
    expect(eventsOfType(setup.projectEvents(), 'turn_failed')).toEqual([
      expect.objectContaining({
        projectId: PROJECT_ID,
        turnId: REPAIR_TURN_ID,
        reason: 'llm_timeout',
      }),
    ]);
    expect(setup.headRevisionId()).toBe(BASE_REVISION_ID);
    expect(setup.previewJobQueue.enqueuedJobs).toEqual([]);
  });
});
