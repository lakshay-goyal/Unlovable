import { afterAll, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';

import type { CodeGenerationWorkerJob } from '@repo/service-integrations/plans';

// The stream publishes over Redis; record events instead.
const publishedEvents: Array<{ type: string; stage?: string; delta?: string }> = [];
const stageLogs: Array<{ stage: string; level?: string }> = [];
await mock.module('code-generation-worker/src/features/code-generation/legacy/events.ts', () => ({
  publishSafely: async (event: { type: string; delta?: string }) => {
    publishedEvents.push(event);
  },
  publishStageLog: async (_job: unknown, log: { stage: string; level?: string }) => {
    stageLogs.push(log);
  },
}));

process.env.OPENROUTER_API_KEY ??= 'test-key';
const { streamCodeGeneration } =
  await import('code-generation-worker/src/features/code-generation/legacy/openrouter.ts');

const job = {
  jobId: 'job-1',
  codeGenerationId: 'cg-1',
  planId: 'plan-1',
  userId: 'user-1',
  prompt: 'Build a todo app',
  techStack: 'reactjs',
  mode: 'create',
  generatedPlan: {},
  queryMeaning: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  workerId: 'worker-1',
  assignedAt: '2026-01-01T00:00:00.000Z',
} as unknown as CodeGenerationWorkerJob;

function sseResponse(lines: string[]): Response {
  return new Response(`${lines.join('\n')}\n`, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

const fetchSpy = spyOn(globalThis, 'fetch');

beforeEach(() => {
  publishedEvents.length = 0;
  stageLogs.length = 0;
  fetchSpy.mockReset();
});

afterAll(() => {
  fetchSpy.mockRestore();
});

describe('streamCodeGeneration chunk parsing', () => {
  test('accumulates content deltas and ignores comments, usage-only chunks and [DONE]', async () => {
    fetchSpy.mockResolvedValue(
      sseResponse([
        ': OPENROUTER PROCESSING',
        'data: {"choices":[{"delta":{"content":"<a>"}}]}',
        'data: {"choices":[{"delta":{"content":"</a>"},"finish_reason":"stop"}]}',
        'data: {"choices":[],"usage":{"prompt_tokens":1,"completion_tokens":2}}',
        'data: [DONE]',
      ])
    );

    const xml = await streamCodeGeneration(job, null);

    expect(xml).toBe('<a></a>');
    expect(
      publishedEvents.filter((event) => event.type === 'xml_chunk').map((e) => e.delta)
    ).toEqual(['<a>', '</a>']);
  });

  test('a malformed chunk is skipped with a warning instead of throwing mid-stream', async () => {
    fetchSpy.mockResolvedValue(
      sseResponse([
        'data: {"choices":[{"delta":{"content":"<a>"}}]}',
        'data: {"choices":[{"delta":{"content":"oops"',
        'data: [1,2,3]',
        'data: {"choices":[{"delta":{"content":"</a>"}}]}',
        'data: [DONE]',
      ])
    );

    const xml = await streamCodeGeneration(job, null);

    expect(xml).toBe('<a></a>');
    expect(
      stageLogs.filter((log) => log.stage === 'openrouter.stream.malformed_chunk')
    ).toHaveLength(2);
  });

  test('an error object in the stream fails generation with the provider message', async () => {
    fetchSpy.mockResolvedValue(
      sseResponse([
        'data: {"choices":[{"delta":{"content":"<a>"}}]}',
        'data: {"error":{"message":"Upstream overloaded","code":502}}',
      ])
    );

    expect(streamCodeGeneration(job, null)).rejects.toThrow('Upstream overloaded');
  });
});
