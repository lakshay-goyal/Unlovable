import { describe, expect, test } from 'bun:test';
import {
  describeFileSteps,
  describePreviewProgress,
  getCreateTurnReply,
  getFollowUpTurnReply,
  isCodegenBusy,
  isTurnBusy,
  previewStateFromSandboxStatus,
} from 'web/features/playground/utils/builder-chat-copy.ts';

import type {
  BuilderChatFileStep,
  BuilderChatTurn,
} from '@repo/shared-types/web/features/playground/utils/builder-chat-timeline';

function turn(overrides: Partial<BuilderChatTurn> = {}): BuilderChatTurn {
  return {
    key: 'turn-1',
    turnId: 'turn-1',
    kind: 'edit',
    userMessage: 'make it blue',
    status: 'running',
    createdAt: '2026-12-07T10:00:00.000Z',
    replyText: '',
    nextChunkIndex: 0,
    appliedPaths: [],
    failedEdits: [],
    revisionId: null,
    summary: null,
    errorMessage: null,
    preview: null,
    ...overrides,
  };
}

function step(overrides: Partial<BuilderChatFileStep>): BuilderChatFileStep {
  return { path: 'a.ts', operation: 'create', status: 'done', detail: null, ...overrides };
}

describe('getCreateTurnReply', () => {
  test.each(['queued', 'assigned'])('a %s build says it is waiting for a builder', (status) => {
    expect(getCreateTurnReply({ codegenStatus: status, fileCount: 0, summary: null })).toEqual({
      text: 'Got it. Waiting for a free builder to start on your app…',
      busy: true,
    });
  });

  test('a running build plans first, then introduces the file list', () => {
    expect(getCreateTurnReply({ codegenStatus: 'running', fileCount: 0, summary: null }).text).toBe(
      'Planning the files for your app…'
    );
    expect(getCreateTurnReply({ codegenStatus: 'running', fileCount: 3, summary: null }).text).toBe(
      'Building your app. Here is every file as I write it:'
    );
  });

  test('a finished build uses the stored summary, or invites a change without one', () => {
    expect(
      getCreateTurnReply({ codegenStatus: 'completed', fileCount: 3, summary: 'Built it.' })
    ).toEqual({ text: 'Built it.', busy: false });
    expect(
      getCreateTurnReply({ codegenStatus: 'completed', fileCount: 3, summary: '  ' }).text
    ).toBe('Your app is ready. Ask me for any change and I will update it here.');
  });

  test('a failed build says so and is not busy', () => {
    expect(getCreateTurnReply({ codegenStatus: 'failed', fileCount: 1, summary: null })).toEqual({
      text: 'I could not finish building your app.',
      busy: false,
    });
  });
});

describe('getFollowUpTurnReply', () => {
  test('each stage of a change has its own busy message', () => {
    expect(getFollowUpTurnReply(turn({ status: 'sending' }), null, 0).text).toBe(
      'Sending your request…'
    );
    expect(getFollowUpTurnReply(turn({ status: 'queued' }), null, 0).text).toBe(
      'Got it. Starting on your change…'
    );
    expect(getFollowUpTurnReply(turn(), null, 0).text).toBe(
      'Reading your project to plan the change…'
    );
    expect(getFollowUpTurnReply(turn(), null, 2).text).toBe('Making the change:');
    expect(getFollowUpTurnReply(turn(), 'Making it blue', 2)).toEqual({
      text: 'Making it blue',
      busy: true,
    });
  });

  test('a finished change prefers the final summary, then the streamed one, then a default', () => {
    expect(
      getFollowUpTurnReply(turn({ status: 'completed', summary: 'Final.' }), 'Draft', 1).text
    ).toBe('Final.');
    expect(getFollowUpTurnReply(turn({ status: 'completed' }), 'Draft', 1).text).toBe('Draft');
    expect(getFollowUpTurnReply(turn({ status: 'completed' }), null, 1)).toEqual({
      text: 'Your change is ready.',
      busy: false,
    });
  });

  test('an automatic repair explains the preview error instead of echoing a request', () => {
    expect(getFollowUpTurnReply(turn({ kind: 'repair', status: 'queued' }), null, 0).text).toBe(
      'Your preview hit an error. I will fix it next…'
    );
    expect(getFollowUpTurnReply(turn({ kind: 'repair', status: 'failed' }), null, 0).text).toBe(
      'I could not fix the preview error.'
    );
  });

  test('a failed change says so and is not busy', () => {
    expect(getFollowUpTurnReply(turn({ status: 'failed' }), null, 0)).toEqual({
      text: 'I could not make this change.',
      busy: false,
    });
  });
});

describe('describeFileSteps', () => {
  test('while busy it counts the files done so far', () => {
    const steps = [step({}), step({ status: 'writing' })];

    expect(describeFileSteps(steps, true)).toBe('Writing files · 1 of 2 done');
  });

  test('when finished it counts each kind of change', () => {
    const steps = [
      step({ operation: 'create' }),
      step({ operation: 'create' }),
      step({ operation: 'update' }),
      step({ operation: 'delete' }),
    ];

    expect(describeFileSteps(steps, false)).toBe(
      'Created 2 files · updated 1 file · deleted 1 file'
    );
    expect(describeFileSteps([step({ operation: 'update' })], false)).toBe('Updated 1 file');
    expect(describeFileSteps([], false)).toBe('No file changes');
  });
});

describe('busy and preview helpers', () => {
  test('only queued, assigned and running builds are busy', () => {
    expect(
      ['queued', 'assigned', 'running', 'completed', 'failed', 'saved'].map(isCodegenBusy)
    ).toEqual([true, true, true, false, false, false]);
  });

  test('only unfinished turns are busy', () => {
    expect(
      (['sending', 'queued', 'running', 'completed', 'failed'] as const).map((status) =>
        isTurnBusy(turn({ status }))
      )
    ).toEqual([true, true, true, false, false]);
  });

  test('sandbox states map to a preview line', () => {
    expect(previewStateFromSandboxStatus('ready')).toBe('ready');
    expect(previewStateFromSandboxStatus('failed')).toBe('failed');
    expect(previewStateFromSandboxStatus('creating')).toBe('updating');
    expect(previewStateFromSandboxStatus(null)).toBeNull();
    expect(describePreviewProgress('updating')).toBe('Updating the preview…');
    expect(describePreviewProgress('ready')).toBe('Preview is ready.');
    expect(describePreviewProgress('failed')).toBe('The preview failed to start.');
    expect(describePreviewProgress(null)).toBeNull();
  });
});
