import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, test } from 'bun:test';
import {
  addPendingTurn,
  applyProjectEventToTimeline,
  confirmPendingTurn,
  EMPTY_BUILDER_CHAT_TIMELINE,
  getCreateTurnFileSteps,
  getStreamingSummary,
  getTurnFileSteps,
  mergeTurnHistory,
  rejectPendingTurn,
} from 'web/features/playground/utils/builder-chat-timeline.ts';

import type { GeneratedCodeAction, ProjectStreamEvent, TurnSummary } from '@repo/shared-types';
import type {
  BuilderChatTimeline,
  BuilderChatTurn,
} from '@repo/shared-types/web/features/playground/utils/builder-chat-timeline';

const PROJECT_ID = 'project-1';
const TURN_ID = 'turn-2';
const PENDING_KEY = 'pending-1';
const EDIT_REPLY = readFileSync(join(import.meta.dir, '__fixtures__', 'edit-reply.xml'), 'utf8');

function at(minute: number): string {
  return `2026-12-07T10:${String(minute).padStart(2, '0')}:00.000Z`;
}

function turnSummary(overrides: Partial<TurnSummary> = {}): TurnSummary {
  return {
    id: TURN_ID,
    projectId: PROJECT_ID,
    threadId: 'thread-1',
    kind: 'edit',
    status: 'queued',
    userMessage: 'make the hero darker',
    assistantSummary: null,
    baseRevisionId: 'revision-1',
    resultRevisionId: null,
    parentTurnId: null,
    repairAttempt: 0,
    failureReason: null,
    errorMessage: null,
    createdAt: at(5),
    startedAt: null,
    completedAt: null,
    ...overrides,
  };
}

const started: ProjectStreamEvent = {
  type: 'turn_started',
  projectId: PROJECT_ID,
  turnId: TURN_ID,
  kind: 'edit',
  createdAt: at(5),
};

function completed(summary: string | null): ProjectStreamEvent {
  return {
    type: 'turn_completed',
    projectId: PROJECT_ID,
    turnId: TURN_ID,
    revisionId: 'revision-2',
    summary,
    createdAt: at(6),
  };
}

function failed(message: string): ProjectStreamEvent {
  return {
    type: 'turn_failed',
    projectId: PROJECT_ID,
    turnId: TURN_ID,
    reason: 'llm_timeout',
    message,
    createdAt: at(6),
  };
}

function delta(chunkIndex: number, text: string): ProjectStreamEvent {
  return {
    type: 'llm_delta',
    projectId: PROJECT_ID,
    turnId: TURN_ID,
    chunkIndex,
    delta: text,
    createdAt: at(5),
  };
}

function applied(path: string): ProjectStreamEvent {
  return {
    type: 'edit_applied',
    projectId: PROJECT_ID,
    turnId: TURN_ID,
    path,
    strategy: 'exact',
    createdAt: at(6),
  };
}

function applyAll(
  timeline: BuilderChatTimeline,
  events: ProjectStreamEvent[]
): BuilderChatTimeline {
  return events.reduce(applyProjectEventToTimeline, timeline);
}

function onlyTurn(timeline: BuilderChatTimeline): BuilderChatTurn {
  expect(timeline.turns).toHaveLength(1);
  return timeline.turns[0]!;
}

/** The pending message the user just sent, accepted by the backend. */
function confirmedEdit(): BuilderChatTimeline {
  const pending = addPendingTurn(EMPTY_BUILDER_CHAT_TIMELINE, {
    key: PENDING_KEY,
    message: 'make the hero darker',
    createdAt: at(5),
  });
  return confirmPendingTurn(pending, PENDING_KEY, turnSummary());
}

describe('sending a follow-up change', () => {
  test('the message shows at once as sending, then becomes the queued turn the backend created', () => {
    const pending = addPendingTurn(EMPTY_BUILDER_CHAT_TIMELINE, {
      key: PENDING_KEY,
      message: 'make the hero darker',
      createdAt: at(5),
    });

    expect(onlyTurn(pending)).toMatchObject({
      userMessage: 'make the hero darker',
      status: 'sending',
      turnId: null,
    });
    expect(onlyTurn(confirmPendingTurn(pending, PENDING_KEY, turnSummary()))).toMatchObject({
      key: PENDING_KEY,
      turnId: TURN_ID,
      status: 'queued',
      userMessage: 'make the hero darker',
    });
  });

  test('a refused request keeps the message and shows why under it', () => {
    const pending = addPendingTurn(EMPTY_BUILDER_CHAT_TIMELINE, {
      key: PENDING_KEY,
      message: 'make the hero darker',
      createdAt: at(5),
    });

    expect(onlyTurn(rejectPendingTurn(pending, PENDING_KEY, 'Busy.'))).toMatchObject({
      userMessage: 'make the hero darker',
      status: 'failed',
      errorMessage: 'Busy.',
    });
  });

  test('when the stream announces the turn before the request answers, the message is not shown twice', () => {
    const pending = addPendingTurn(EMPTY_BUILDER_CHAT_TIMELINE, {
      key: PENDING_KEY,
      message: 'make the hero darker',
      createdAt: at(5),
    });
    const announced = applyAll(pending, [started, delta(0, '<edits><summary>Dark')]);
    const confirmed = confirmPendingTurn(announced, PENDING_KEY, turnSummary());

    expect(onlyTurn(confirmed)).toMatchObject({
      key: PENDING_KEY,
      turnId: TURN_ID,
      status: 'running',
      userMessage: 'make the hero darker',
      replyText: '<edits><summary>Dark',
    });
  });

  test('progress that arrived under the turn id before the answer is folded into the message', () => {
    const pending = addPendingTurn(EMPTY_BUILDER_CHAT_TIMELINE, {
      key: PENDING_KEY,
      message: 'make the hero darker',
      createdAt: at(5),
    });
    // llm_delta carries no kind, so it cannot adopt the pending message by itself.
    const early = applyAll(pending, [delta(0, '<edits>'), delta(1, '<summary>')]);
    expect(early.turns).toHaveLength(2);

    const confirmed = confirmPendingTurn(early, PENDING_KEY, turnSummary());

    expect(onlyTurn(confirmed)).toMatchObject({
      key: PENDING_KEY,
      userMessage: 'make the hero darker',
      replyText: '<edits><summary>',
      nextChunkIndex: 2,
      status: 'running',
    });
  });
});

describe('following a change on the project stream', () => {
  test('a started then completed turn ends with its summary, and a redelivered completion changes nothing', () => {
    const done = applyAll(confirmedEdit(), [started, completed('Made the hero darker.')]);
    const again = applyProjectEventToTimeline(done, completed('Made the hero darker.'));

    expect(onlyTurn(done)).toMatchObject({ status: 'completed', summary: 'Made the hero darker.' });
    expect(again).toEqual(done);
  });

  test('a redelivered turn_started after a reconnect changes nothing', () => {
    const once = applyProjectEventToTimeline(confirmedEdit(), started);

    expect(applyProjectEventToTimeline(once, started)).toEqual(once);
  });

  test.each([null, '', '   '])(
    'a completion with blank summary %p keeps the summary the model streamed',
    (summary) => {
      const done = applyAll(confirmedEdit(), [delta(0, EDIT_REPLY), completed(summary)]);
      const turn = onlyTurn(done);

      expect(turn.summary).toBeNull();
      expect(getStreamingSummary(turn)).toBe('Made the hero headline darker & added a footer.');
    }
  );

  test('a failed turn keeps the first failure message when the failure is redelivered', () => {
    const once = applyAll(confirmedEdit(), [started, failed('The model timed out.')]);
    const twice = applyProjectEventToTimeline(once, failed('Something else.'));

    expect(onlyTurn(twice)).toMatchObject({
      status: 'failed',
      errorMessage: 'The model timed out.',
    });
  });

  test('a late turn_started never moves a finished turn back to running', () => {
    const done = applyAll(confirmedEdit(), [completed('Done.'), started]);

    expect(onlyTurn(done).status).toBe('completed');
  });

  test('events never mutate the timeline they are given', () => {
    const timeline = confirmedEdit();
    const snapshot = structuredClone(timeline);

    applyAll(timeline, [started, delta(0, 'x'), applied('a.ts'), completed('Done.')]);

    expect(timeline).toEqual(snapshot);
  });

  test('stage logs leave the chat unchanged', () => {
    const timeline = confirmedEdit();
    const log: ProjectStreamEvent = {
      type: 'stage_log',
      projectId: PROJECT_ID,
      turnId: TURN_ID,
      stage: 'codegen.edit.apply',
      level: 'warn',
      message: 'fuzzy match',
      createdAt: at(6),
    };

    expect(applyProjectEventToTimeline(timeline, log)).toBe(timeline);
  });

  test('a redelivered reply chunk is ignored and chunk 0 again starts the reply over', () => {
    const streamed = applyAll(confirmedEdit(), [delta(0, 'a'), delta(1, 'b'), delta(1, 'b')]);
    expect(onlyTurn(streamed).replyText).toBe('ab');

    const restarted = applyProjectEventToTimeline(streamed, delta(0, 'z'));
    expect(onlyTurn(restarted)).toMatchObject({ replyText: 'z', nextChunkIndex: 1 });
  });

  test('the preview line follows the turn’s revision and ignores other revisions', () => {
    const committed = applyProjectEventToTimeline(confirmedEdit(), {
      type: 'revision_committed',
      projectId: PROJECT_ID,
      turnId: TURN_ID,
      revisionId: 'revision-2',
      revisionNumber: 2,
      source: 'edit',
      fileCount: 10,
      changedPaths: ['src/App.tsx'],
      createdAt: at(6),
    });
    expect(onlyTurn(committed).preview).toBe('updating');

    const otherRevision = applyProjectEventToTimeline(committed, {
      type: 'preview_ready',
      projectId: PROJECT_ID,
      revisionId: 'revision-9',
      sandboxId: 'sandbox-1',
      previewUrl: 'https://3000-abc.e2b.app',
      createdAt: at(7),
    });
    expect(onlyTurn(otherRevision).preview).toBe('updating');

    const ready = applyProjectEventToTimeline(otherRevision, {
      type: 'preview_ready',
      projectId: PROJECT_ID,
      revisionId: 'revision-2',
      sandboxId: 'sandbox-1',
      previewUrl: 'https://3000-abc.e2b.app',
      createdAt: at(7),
    });
    expect(onlyTurn(ready).preview).toBe('ready');
  });
});

describe('loading the chat history', () => {
  test('stored turns show oldest first with the first prompt at the top', () => {
    const timeline = mergeTurnHistory(EMPTY_BUILDER_CHAT_TIMELINE, [
      turnSummary({
        id: 'turn-1',
        kind: 'create',
        status: 'completed',
        userMessage: 'A portfolio for a product designer',
        createdAt: at(1),
      }),
      turnSummary({ status: 'completed', assistantSummary: 'Made it darker.' }),
    ]);

    expect(timeline.turns.map((turn) => [turn.kind, turn.userMessage, turn.summary])).toEqual([
      ['create', 'A portfolio for a product designer', null],
      ['edit', 'make the hero darker', 'Made it darker.'],
    ]);
  });

  test('history fills in the message of a turn first seen on the replayed stream, keeping its progress', () => {
    const replayed = applyAll(EMPTY_BUILDER_CHAT_TIMELINE, [started, delta(0, EDIT_REPLY)]);
    expect(onlyTurn(replayed).userMessage).toBeNull();

    const merged = mergeTurnHistory(replayed, [turnSummary({ status: 'running' })]);

    expect(onlyTurn(merged)).toMatchObject({
      userMessage: 'make the hero darker',
      replyText: EDIT_REPLY,
      status: 'running',
    });
  });

  test('a stale stored status never moves a turn the stream finished back to running', () => {
    const done = applyAll(EMPTY_BUILDER_CHAT_TIMELINE, [started, completed('Done.')]);

    const merged = mergeTurnHistory(done, [turnSummary({ status: 'running' })]);

    expect(onlyTurn(merged)).toMatchObject({ status: 'completed', summary: 'Done.' });
  });

  test('stored failures and cancellations show as failed with a reason', () => {
    const timeline = mergeTurnHistory(EMPTY_BUILDER_CHAT_TIMELINE, [
      turnSummary({ id: 'turn-a', status: 'failed', errorMessage: 'No edits.', createdAt: at(2) }),
      turnSummary({ id: 'turn-b', status: 'cancelled', createdAt: at(3) }),
    ]);

    expect(timeline.turns.map((turn) => [turn.status, turn.errorMessage])).toEqual([
      ['failed', 'No edits.'],
      ['failed', 'This change was cancelled.'],
    ]);
  });

  test('a message still sending stays below the loaded history', () => {
    const pending = addPendingTurn(EMPTY_BUILDER_CHAT_TIMELINE, {
      key: PENDING_KEY,
      message: 'add a footer',
      createdAt: at(0),
    });

    const merged = mergeTurnHistory(pending, [turnSummary({ status: 'completed' })]);

    expect(merged.turns.map((turn) => turn.userMessage)).toEqual([
      'make the hero darker',
      'add a footer',
    ]);
  });
});

describe('getTurnFileSteps', () => {
  test('mid-stream, finished files are done and the file being written spins', () => {
    const partial = EDIT_REPLY.slice(0, EDIT_REPLY.indexOf('export function Footer'));
    const turn = onlyTurn(applyAll(confirmedEdit(), [started, delta(0, partial)]));

    expect(getTurnFileSteps(turn)).toEqual([
      { path: 'src/components/Hero.tsx', operation: 'update', status: 'done', detail: null },
      { path: 'src/components/Footer.tsx', operation: 'create', status: 'writing', detail: null },
    ]);
  });

  test('a completed change shows every file done, failed files with their reason, and late files last', () => {
    const turn = onlyTurn(
      applyAll(confirmedEdit(), [
        started,
        delta(0, EDIT_REPLY),
        applied('src/components/Hero.tsx'),
        {
          type: 'edit_failed',
          projectId: PROJECT_ID,
          turnId: TURN_ID,
          path: 'src/App.tsx',
          reason: 'SEARCH text not found',
          createdAt: at(6),
        },
        applied('src/main.tsx'),
        completed('Done.'),
      ])
    );

    expect(getTurnFileSteps(turn).map((step) => [step.path, step.status, step.detail])).toEqual([
      ['src/components/Hero.tsx', 'done', null],
      ['src/components/Footer.tsx', 'done', null],
      ['src/legacy/Old.tsx', 'done', null],
      ['src/App.tsx', 'failed', 'SEARCH text not found'],
      ['src/main.tsx', 'done', null],
    ]);
  });

  test('when the change fails, files that were never applied show as stopped, since nothing was committed', () => {
    const partial = EDIT_REPLY.slice(0, EDIT_REPLY.indexOf('export function Footer'));
    const turn = onlyTurn(
      applyAll(confirmedEdit(), [started, delta(0, partial), failed('Timed out.')])
    );

    expect(getTurnFileSteps(turn).map((step) => step.status)).toEqual(['stopped', 'stopped']);
  });
});

describe('getCreateTurnFileSteps', () => {
  const starterPaths = new Set(['src/main.tsx']);
  const actions: GeneratedCodeAction[] = [
    { id: 'a0', type: 'chatbot-header', content: 'Building' },
    { id: 'a1', type: 'file', filePath: 'src/main.tsx', content: 'x' },
    { id: 'a2', type: 'shell', content: 'npm install' },
    { id: 'a3', type: 'file', filePath: 'src/App.tsx', content: 'y' },
    { id: 'a4', type: 'file', filePath: 'src/main.tsx', content: 'z' },
    { id: 'a5', type: 'file', filePath: 'src/Hero.tsx', content: '' },
  ];

  test('while building, only file actions show, starter files count as edits, and the newest file spins', () => {
    expect(getCreateTurnFileSteps({ actions, starterPaths, codegenStatus: 'running' })).toEqual([
      { path: 'src/main.tsx', operation: 'update', status: 'done', detail: null },
      { path: 'src/App.tsx', operation: 'create', status: 'done', detail: null },
      { path: 'src/Hero.tsx', operation: 'create', status: 'writing', detail: null },
    ]);
  });

  test('a finished build shows every file done', () => {
    const steps = getCreateTurnFileSteps({ actions, starterPaths, codegenStatus: 'completed' });

    expect(steps.map((step) => step.status)).toEqual(['done', 'done', 'done']);
  });

  test('a failed build shows the file it stopped on', () => {
    const steps = getCreateTurnFileSteps({ actions, starterPaths, codegenStatus: 'failed' });

    expect(steps.map((step) => step.status)).toEqual(['done', 'done', 'stopped']);
  });

  test('no actions yet means no file rows', () => {
    expect(getCreateTurnFileSteps({ actions: [], starterPaths, codegenStatus: 'queued' })).toEqual(
      []
    );
  });
});
