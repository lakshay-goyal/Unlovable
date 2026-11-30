/**
 * Review 07 findings for the repair processor: F1 (re-delivery after the commit must not call the
 * model again) and F3 (focus paths come from the whole error text, not the prompt's tail).
 */
/**
 * Review 07 findings for the repair processor: F1 (re-delivery after the commit must not call the
 * model again) and F3 (focus paths come from the whole error text, not the prompt's tail).
 */
import { describe, expect, test } from 'bun:test';
import { REPAIR_ERROR_TEXT_MAX_CHARACTERS } from 'code-generation-worker/src/features/edits/edit-prompts.ts';
import { LlmCallFailedError } from 'code-generation-worker/src/features/llm/llm-types.ts';

import {
  BASE_REVISION_ID,
  PROJECT_ID,
  REPAIR_TURN_ID,
  buildRepairJobPayload,
  createEditJobTestSetup,
} from './__test-helpers__/edit-test-setup';

import type { ProjectStreamEvent } from '@repo/shared-types';

const HERO_PATH = 'src/components/hero.tsx';
const FOOTER_PATH = 'src/components/footer.tsx';

function eventsOfType<TType extends ProjectStreamEvent['type']>(
  events: ProjectStreamEvent[],
  type: TType
): Extract<ProjectStreamEvent, { type: TType }>[] {
  return events.filter(
    (event): event is Extract<ProjectStreamEvent, { type: TType }> => event.type === type
  );
}

describe('repair processor review fixes', () => {
  // F1 (E13)
  test('a re-delivered repair that already committed completes with its revision without a model call', async () => {
    const setup = await createEditJobTestSetup({ currentTurnStatus: 'running' });
    setup.seedRepairTurns();
    await setup.revisionStore.commitRevision({
      projectId: PROJECT_ID,
      turnId: REPAIR_TURN_ID,
      parentRevisionId: BASE_REVISION_ID,
      source: 'repair',
      techStack: 'reactjs',
      title: 'First repair attempt',
      files: setup.baseFiles.map((file) =>
        file.path === HERO_PATH ? { ...file, content: `${file.content}// fixed\n` } : file
      ),
    });
    setup.setProjectHead('rev_2');
    setup.llmStreamClient.scriptError(
      new LlmCallFailedError('total_timeout', 'The call took longer than 300 seconds.')
    );

    await expect(setup.runRepair()).resolves.toBeUndefined();

    expect(setup.llmStreamClient.requests).toHaveLength(0);
    expect(setup.turn(REPAIR_TURN_ID)).toMatchObject({
      status: 'completed',
      resultRevisionId: 'rev_2',
    });
    expect(eventsOfType(setup.projectEvents(), 'revision_committed')).toEqual([
      expect.objectContaining({ revisionId: 'rev_2', source: 'repair' }),
    ]);
    expect(eventsOfType(setup.projectEvents(), 'turn_failed')).toEqual([]);
  });

  // F3 (R14) — TP28 variant: the file is named only in the head of a long error
  test('a repair puts the file named in the first line first even when the error is longer than the prompt cap', async () => {
    const setup = await createEditJobTestSetup();
    setup.seedRepairTurns();
    setup.llmStreamClient.scriptError(
      new LlmCallFailedError('idle_timeout', 'No text for 60 seconds.')
    );
    const traceLine = '    at processTicksAndRejections (node:internal/process/task_queues:95:5)\n';
    const errorText = `./src/components/footer.tsx:2:10\nType error: Unexpected token.\n${traceLine.repeat(
      Math.ceil((REPAIR_ERROR_TEXT_MAX_CHARACTERS + 500) / traceLine.length)
    )}`;
    expect(errorText.indexOf(FOOTER_PATH)).toBeLessThan(
      errorText.length - REPAIR_ERROR_TEXT_MAX_CHARACTERS
    );

    await setup.runRepair(buildRepairJobPayload({ errorText }));

    const userMessage = setup.llmStreamClient.requests[0]!.messages.at(-1)!.content;
    expect(userMessage.match(/--- file: (\S+) ---/)?.[1]).toBe(FOOTER_PATH);
  });
});
