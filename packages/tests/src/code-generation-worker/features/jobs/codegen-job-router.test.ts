import { describe, expect, test } from 'bun:test';
import { createCodegenJobRouter } from 'code-generation-worker/src/features/jobs/codegen-job-router.ts';

import { PermanentJobFailure } from '@repo/durable-job-runtime';

import type { CodegenJobPayload } from '@repo/shared-types';
import type {
  JobEnvelope,
  JobHandlerContext,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

const context: JobHandlerContext = {
  jobId: 'job-1',
  workerName: 'codegen-worker-1',
  attempt: 1,
  extendLease: async () => undefined,
};

function envelope(payload: CodegenJobPayload): JobEnvelope<CodegenJobPayload> {
  return {
    jobId: 'job-1',
    attempt: 1,
    enqueuedAt: '2026-11-28T00:00:00.000Z',
    availableAt: '2026-11-28T00:00:00.000Z',
    traceId: 'trace-1',
    payload,
  };
}

const editPayload: CodegenJobPayload = {
  kind: 'codegen.edit',
  projectId: 'project-1',
  threadId: 'thread-1',
  turnId: 'turn-1',
  userId: 'user-1',
  baseRevisionId: 'rev-1',
  userMessage: 'Make it blue',
  techStack: 'reactjs',
};

const repairPayload: CodegenJobPayload = {
  kind: 'codegen.repair',
  projectId: 'project-1',
  threadId: 'thread-1',
  turnId: 'turn-2',
  parentTurnId: 'turn-1',
  userId: 'user-1',
  baseRevisionId: 'rev-1',
  repairAttempt: 1,
  errorText: 'boom',
  techStack: 'reactjs',
};

const createPayload: CodegenJobPayload = {
  kind: 'codegen.create',
  projectId: 'project-1',
  threadId: 'thread-1',
  turnId: 'turn-0',
  codeGenerationId: 'cg-1',
  planId: 'plan-1',
  userId: 'user-1',
  prompt: 'A todo app',
  techStack: 'reactjs',
  mode: 'build',
  generatedPlan: { title: 'Todo', summary: 'A todo app', sections: [] },
  queryMeaning: null,
};

function routerThatRecordsWhichProcessorRan() {
  const handled: Array<{ processor: string; payload: CodegenJobPayload }> = [];
  const route = createCodegenJobRouter({
    processCreateJob: async (payload) => void handled.push({ processor: 'create', payload }),
    processEditJob: async (payload) => void handled.push({ processor: 'edit', payload }),
    processRepairJob: async (payload) => void handled.push({ processor: 'repair', payload }),
  });
  return { route, handled };
}

describe('codegen job router', () => {
  // TP23 (R9)
  test('TP23 each job kind reaches its own processor with its payload', async () => {
    const { route, handled } = routerThatRecordsWhichProcessorRan();

    await route(envelope(createPayload), context);
    await route(envelope(editPayload), context);
    await route(envelope(repairPayload), context);

    expect(handled).toEqual([
      { processor: 'create', payload: createPayload },
      { processor: 'edit', payload: editPayload },
      { processor: 'repair', payload: repairPayload },
    ]);
  });

  // TP23 (R9, E5)
  test('TP23 an unknown kind is a permanent failure that is never retried', async () => {
    const { route, handled } = routerThatRecordsWhichProcessorRan();
    const unknown = { ...editPayload, kind: 'codegen.banana' } as unknown as CodegenJobPayload;

    let error: unknown = null;
    try {
      await route(envelope(unknown), context);
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(PermanentJobFailure);
    expect((error as Error).message).toBe('Unknown codegen job kind "codegen.banana".');
    expect(handled).toEqual([]);
  });

  test('TP23 a processor error propagates so the consumer can retry it', async () => {
    const route = createCodegenJobRouter({
      processCreateJob: async () => undefined,
      processEditJob: async () => {
        throw new Error('transient');
      },
      processRepairJob: async () => undefined,
    });

    await expect(route(envelope(editPayload), context)).rejects.toThrow('transient');
  });
});
