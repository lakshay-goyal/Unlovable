import { describe, expect, test } from 'bun:test';

import {
  createPlanStreamState,
  GENERIC_PLAN_ERROR_MESSAGE,
  isTerminalPlanStatus,
  planStreamReducer,
  toUserFacingPlanError,
} from '@repo/client-state/src/plan-stream/plan-stream-reducer.ts';

import type {
  GeneratedPlan,
  GeneratedPlanSection,
  PlanStreamEvent,
  PromptPlan,
  QueryMeaning,
  QueryValidationResult,
} from '@repo/shared-types';
import type { PlanStreamState } from '@repo/shared-types/client-state/plan-stream/plan-stream-reducer';

const base = { jobId: 'job-1', planId: 'plan-1', createdAt: '2026-11-29T10:00:00.000Z' };
const workerId = 'worker-1';

const section = (title: string): GeneratedPlanSection => ({ title, items: [`${title} item`] });

const validation: QueryValidationResult = {
  status: 'valid',
  isValid: true,
  confidence: 0.9,
  reason: 'clear request',
  normalizedQuery: 'todo app',
  rejectedCategories: [],
};

const meaning: QueryMeaning = {
  intent: 'build',
  conciseSummary: 'todo',
  enhancedPrompt: 'Build a todo app',
  targetAudience: 'people',
  requestedOutcome: 'app',
  constraints: [],
  assumptions: [],
  missingContext: [],
};

const generatedPlan: GeneratedPlan = {
  title: 'Todo',
  summary: 'A todo app',
  sections: [section('A'), section('B')],
  designMarkdown: '# Design',
};

const savedPlan: PromptPlan = {
  id: 'plan-1',
  jobId: 'job-1',
  prompt: 'todo app',
  techStack: 'reactjs',
  mode: 'plan',
  status: 'queued',
  createdAt: base.createdAt,
};

function play(
  events: PlanStreamEvent[],
  state: PlanStreamState = createPlanStreamState(savedPlan)
) {
  return events.reduce(
    (current, event) => planStreamReducer(current, { type: 'stream_event', event }),
    state
  );
}

function chunk(chunkIndex: number, content: GeneratedPlanSection): PlanStreamEvent {
  return { ...base, type: 'chunk', workerId, chunkIndex, content };
}

describe('createPlanStreamState', () => {
  test('starts empty and saved without a plan', () => {
    const state = createPlanStreamState();

    expect(state.plan).toBeNull();
    expect(state.status).toBe('saved');
    expect(state.sections).toEqual([]);
    expect(state.errorMessage).toBeNull();
  });

  test('copies a completed plan, including components and design markdown', () => {
    const state = createPlanStreamState({
      ...savedPlan,
      status: 'completed',
      workerId,
      queryMeaning: meaning,
      generatedPlan: { ...generatedPlan, components: [] },
    });

    expect(state.status).toBe('completed');
    expect(state.workerId).toBe(workerId);
    expect(state.enhancedPrompt).toBe('Build a todo app');
    expect(state.sections).toEqual(generatedPlan.sections);
    expect(state.designMarkdown).toBe('# Design');
  });
});

describe('planStreamReducer stream events', () => {
  test('heartbeat returns the same state object', () => {
    const state = createPlanStreamState(savedPlan);

    expect(play([{ ...base, type: 'heartbeat' }], state)).toBe(state);
  });

  test('claimed marks the plan running on that worker', () => {
    const state = play([{ ...base, type: 'claimed', workerId, message: 'claimed' }]);

    expect(state.status).toBe('running');
    expect(state.workerId).toBe(workerId);
  });

  test('meaning deltas accumulate and the final meaning does not overwrite them', () => {
    const state = play([
      { ...base, type: 'query_validation', workerId, validation },
      { ...base, type: 'query_meaning_delta', workerId, delta: 'Build ' },
      { ...base, type: 'query_meaning_delta', workerId, delta: 'it' },
      { ...base, type: 'query_meaning', workerId, meaning },
    ]);

    expect(state.queryValidation).toEqual(validation);
    expect(state.queryMeaning).toEqual(meaning);
    expect(state.enhancedPrompt).toBe('Build it');
  });

  test('final meaning fills the prompt when no delta arrived', () => {
    const state = play([{ ...base, type: 'query_meaning', workerId, meaning }]);

    expect(state.enhancedPrompt).toBe('Build a todo app');
  });

  test('design deltas accumulate after components reset the document', () => {
    const state = play([
      { ...base, type: 'design_doc_delta', workerId, delta: 'stale' },
      { ...base, type: 'components_retrieved', workerId, components: [] },
      { ...base, type: 'design_doc_delta', workerId, delta: '# A' },
      { ...base, type: 'design_doc_delta', workerId, delta: '\nB' },
    ]);

    expect(state.designMarkdown).toBe('# A\nB');
  });

  test('the final design document replaces partial streamed deltas', () => {
    const state = play([
      { ...base, type: 'design_doc_delta', workerId, delta: '# Half a doc' },
      {
        ...base,
        type: 'design_doc',
        workerId,
        design: { markdown: '# Fallback design', components: [] },
      },
    ]);

    expect(state.designMarkdown).toBe('# Fallback design');
  });

  test('an empty final design document keeps the streamed text', () => {
    const state = play([
      { ...base, type: 'design_doc_delta', workerId, delta: '# Streamed' },
      { ...base, type: 'design_doc', workerId, design: { markdown: '', components: [] } },
    ]);

    expect(state.designMarkdown).toBe('# Streamed');
  });

  test('chunks arriving out of order keep their chunk position', () => {
    const state = play([chunk(2, section('C')), chunk(0, section('A')), chunk(1, section('B'))]);

    expect(state.sections.map((item) => item.title)).toEqual(['A', 'B', 'C']);
  });

  test('a later chunk never overwrites an earlier one after a gap', () => {
    // Regression: the old `filter(Boolean)` compaction shifted indexes, so chunk 0
    // landing after chunk 2 replaced section C.
    const state = play([chunk(2, section('C')), chunk(0, section('A'))]);

    expect(state.sections.map((item) => item.title)).toEqual(['A', 'C']);
  });

  test('a repeated chunk replaces its own slot only', () => {
    const state = play([chunk(0, section('A')), chunk(1, section('B')), chunk(0, section('A2'))]);

    expect(state.sections.map((item) => item.title)).toEqual(['A2', 'B']);
  });

  test('a chunk clears a previous stream error', () => {
    const errored = planStreamReducer(createPlanStreamState(savedPlan), {
      type: 'error_message_set',
      message: 'Live stream disconnected.',
    });

    expect(play([chunk(0, section('A'))], errored).errorMessage).toBeNull();
  });

  test('completed replaces sections with the final plan and keeps streamed design', () => {
    const state = play([
      chunk(0, section('draft')),
      { ...base, type: 'design_doc_delta', workerId, delta: '# Streamed' },
      {
        ...base,
        type: 'completed',
        workerId,
        plan: { ...generatedPlan, designMarkdown: undefined },
      },
    ]);

    expect(state.status).toBe('completed');
    expect(state.generatedPlan?.title).toBe('Todo');
    expect(state.sections).toEqual(generatedPlan.sections);
    expect(state.designMarkdown).toBe('# Streamed');
  });

  test('error marks the plan failed with the worker message', () => {
    const state = play([{ ...base, type: 'error', message: 'LLM timed out' }]);

    expect(state.status).toBe('failed');
    expect(state.errorMessage).toBe('LLM timed out');
  });

  test('an error event carrying a raw schema issue list shows a plain message instead', () => {
    const rawZodIssues =
      '[ { "origin": "array", "code": "too_big", "maximum": 8, "inclusive": true, "path": [ "constraints" ], "message": "Too big: expected array to have <=8 items" } ]';
    const state = play([{ ...base, type: 'error', message: rawZodIssues }]);

    expect(state.status).toBe('failed');
    expect(state.errorMessage).toBe(GENERIC_PLAN_ERROR_MESSAGE);
  });

  test('events after the plan finished do not reopen it', () => {
    const done = play([{ ...base, type: 'completed', workerId, plan: generatedPlan }]);

    expect(
      play([{ ...base, type: 'queued', message: 'late' }, chunk(5, section('late'))], done)
    ).toBe(done);
  });
});

describe('planStreamReducer plan_loaded', () => {
  test('a different plan replaces the state', () => {
    const streamed = play([chunk(0, section('A'))]);
    const other = { ...savedPlan, id: 'plan-2', status: 'saved' };

    const state = planStreamReducer(streamed, { type: 'plan_loaded', plan: other });

    expect(state.plan?.id).toBe('plan-2');
    expect(state.sections).toEqual([]);
  });

  test('the same plan without saved output keeps what the stream delivered', () => {
    const streamed = play([
      { ...base, type: 'query_meaning', workerId, meaning },
      chunk(0, section('A')),
      { ...base, type: 'design_doc_delta', workerId, delta: '# D' },
    ]);

    const state = planStreamReducer(streamed, {
      type: 'plan_loaded',
      plan: { ...savedPlan, status: 'running' },
    });

    expect(state.status).toBe('running');
    expect(state.queryMeaning).toEqual(meaning);
    expect(state.sections.map((item) => item.title)).toEqual(['A']);
    expect(state.designMarkdown).toBe('# D');
    expect(state.workerId).toBe(workerId);
  });

  test('the same plan with saved output takes the saved sections', () => {
    const streamed = play([chunk(0, section('draft'))]);

    const state = planStreamReducer(streamed, {
      type: 'plan_loaded',
      plan: { ...savedPlan, status: 'completed', generatedPlan },
    });

    expect(state.sections).toEqual(generatedPlan.sections);
    expect(state.status).toBe('completed');
  });

  test('a row read before the stream finished the plan does not reopen it', () => {
    const done = play([{ ...base, type: 'completed', workerId, plan: generatedPlan }]);

    const state = planStreamReducer(done, {
      type: 'plan_loaded',
      plan: { ...savedPlan, status: 'running' },
    });

    expect(state).toBe(done);
  });

  test('a plan without a status loads as saved', () => {
    const { status: _status, ...withoutStatus } = savedPlan;

    expect(
      planStreamReducer(createPlanStreamState(), { type: 'plan_loaded', plan: withoutStatus })
        .status
    ).toBe('saved');
  });
});

describe('planStreamReducer error_message_set', () => {
  test('sets and clears the message, returning the same object when unchanged', () => {
    const initial = createPlanStreamState(savedPlan);
    const withError = planStreamReducer(initial, { type: 'error_message_set', message: 'x' });

    expect(withError.errorMessage).toBe('x');
    expect(planStreamReducer(withError, { type: 'error_message_set', message: 'x' })).toBe(
      withError
    );
    expect(
      planStreamReducer(withError, { type: 'error_message_set', message: null }).errorMessage
    ).toBeNull();
  });
});

describe('isTerminalPlanStatus', () => {
  test.each([
    ['completed', true],
    ['failed', true],
    ['running', false],
    ['queued', false],
    ['saved', false],
  ])('%s -> %p', (status, expected) => {
    expect(isTerminalPlanStatus(status)).toBe(expected);
  });
});

describe('toUserFacingPlanError', () => {
  test.each([
    ['[{"code":"too_big","path":["constraints"]}]'],
    ['{"error":"upstream"}'],
    ['ZodError: invalid input'],
    ['connect ECONNREFUSED 127.0.0.1:5432'],
    ['The model reply was cut off by the max token limit (finish reason "length").'],
    ['Error: boom\n    at run (worker.ts:10:5)'],
  ])('hides internal detail: %s', (message) => {
    expect(toUserFacingPlanError(message)).toBe(GENERIC_PLAN_ERROR_MESSAGE);
  });

  test('keeps a plain sentence and maps empty values to null', () => {
    expect(
      toUserFacingPlanError('The AI took too long to respond. Please try again in a moment.')
    ).toBe('The AI took too long to respond. Please try again in a moment.');
    expect(toUserFacingPlanError('')).toBeNull();
    expect(toUserFacingPlanError(null)).toBeNull();
  });

  test('a failed plan loaded from the server with a raw stored error shows the plain message', () => {
    const state = createPlanStreamState({
      ...savedPlan,
      status: 'failed',
      errorMessage: '[ { "origin": "array", "code": "too_big" } ]',
    });

    expect(state.errorMessage).toBe(GENERIC_PLAN_ERROR_MESSAGE);
  });
});
