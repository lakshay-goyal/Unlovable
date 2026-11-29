import { describe, expect, test } from 'bun:test';

import { parsePlanStreamEvent } from '@repo/validation-schemas/src/events/plan-stream-events.ts';
import { InvalidStreamEventError } from '@repo/validation-schemas/src/events/stream-event-parsing.ts';

import type { PlanStreamEvent } from '@repo/shared-types';

const ids = { jobId: 'job-1', planId: 'plan-1', createdAt: '2026-11-28T10:00:00.000Z' };
const component = {
  componentType: 'HeroSection',
  category: 'Components',
  title: 'Hero',
  source: 'components/hero.md',
  similarity: 0.9,
  impactWeight: 1,
  score: 0.9,
  priority: 1,
  excerpt: 'A hero',
  content: '<Hero />',
};
const section = { title: 'Pages', items: ['Home'] };

const validEvents: PlanStreamEvent[] = [
  { type: 'queued', ...ids, message: 'Queued' },
  { type: 'claimed', ...ids, workerId: 'w-1', message: 'Claimed' },
  {
    type: 'query_validation',
    ...ids,
    workerId: 'w-1',
    validation: {
      status: 'valid',
      isValid: true,
      confidence: 0.9,
      reason: 'ok',
      normalizedQuery: 'todo app',
      rejectedCategories: [],
    },
  },
  {
    type: 'query_meaning',
    ...ids,
    workerId: 'w-1',
    meaning: {
      intent: 'build',
      conciseSummary: 'todo',
      enhancedPrompt: 'a todo app',
      targetAudience: 'people',
      requestedOutcome: 'app',
      constraints: [],
      assumptions: [],
      missingContext: [],
    },
  },
  { type: 'query_meaning_delta', ...ids, workerId: 'w-1', delta: 'to' },
  { type: 'components_retrieved', ...ids, workerId: 'w-1', components: [component] },
  { type: 'design_doc_delta', ...ids, workerId: 'w-1', delta: '# De' },
  {
    type: 'design_doc',
    ...ids,
    workerId: 'w-1',
    design: { markdown: '# Design', components: [component] },
  },
  { type: 'chunk', ...ids, workerId: 'w-1', chunkIndex: 0, content: section },
  {
    type: 'completed',
    ...ids,
    workerId: 'w-1',
    plan: { title: 'Todo', summary: 'A todo app', sections: [section] },
  },
  { type: 'error', ...ids, message: 'boom' },
  { type: 'heartbeat', ...ids },
];

describe('plan stream event schema', () => {
  test.each(validEvents.map((event) => [event.type, event] as const))(
    'a valid %s event is accepted unchanged',
    (_type, event) => {
      expect(parsePlanStreamEvent(event)).toBe(event);
    }
  );

  test('fields added by a newer producer are kept for relays', () => {
    const event = { type: 'heartbeat', ...ids, addedLater: 'x' };

    expect(parsePlanStreamEvent(event)).toEqual(event as never);
  });

  test('an unknown event type is rejected at "type"', () => {
    expect(() => parsePlanStreamEvent({ type: 'teleported', ...ids })).toThrow(
      'Stream event is invalid at "type"'
    );
  });

  test('a completed event whose plan sections are malformed is rejected at that field', () => {
    const event = {
      type: 'completed',
      ...ids,
      workerId: 'w-1',
      plan: { title: 'Todo', summary: 'x', sections: [{ title: 'Pages', items: 'Home' }] },
    };

    expect(() => parsePlanStreamEvent(event)).toThrow(
      'Stream event is invalid at "plan.sections.0.items"'
    );
  });

  test.each([null, 'queued', 42, [], { ...ids }].map((value) => [value] as const))(
    'a non-event value (%p) is rejected',
    (raw) => {
      expect(() => parsePlanStreamEvent(raw)).toThrow(InvalidStreamEventError);
    }
  );

  test('a queued event without its planId is rejected', () => {
    expect(() =>
      parsePlanStreamEvent({ type: 'queued', jobId: 'job-1', createdAt: 'x', message: 'm' })
    ).toThrow('Stream event is invalid at "planId"');
  });
});
