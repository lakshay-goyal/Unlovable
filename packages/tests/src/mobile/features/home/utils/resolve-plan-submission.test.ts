import { describe, expect, test } from 'bun:test';
import { resolvePlanSubmission } from 'mobile/src/features/home/utils/resolve-plan-submission.ts';

import type { CodeGeneration, PlanCreationResponse, PromptPlan } from '@repo/shared-types';

const CREATED_AT = '2026-12-05T10:00:00.000Z';
const stream = { url: 'ws://localhost:3004/ws/codegen?token=t', token: 't', expiresAt: CREATED_AT };

const codeGeneration: CodeGeneration = {
  id: 'codegen-1',
  jobId: 'codegen-job-1',
  planId: 'plan-1',
  status: 'queued',
  createdAt: CREATED_AT,
};

const plan: PromptPlan = {
  id: 'plan-1',
  prompt: 'A todo app',
  techStack: 'reactjs',
  mode: 'plan',
  createdAt: CREATED_AT,
};

function respond(data: PlanCreationResponse['data'], message: string): PlanCreationResponse {
  return { success: true, data, message };
}

describe('resolvePlanSubmission', () => {
  test('follows the queued code generation when build mode answers without a plan', () => {
    const response = respond(
      { codeGeneration, planId: 'plan-1', jobId: 'codegen-job-1', stream },
      'Code generation queued.'
    );

    expect(resolvePlanSubmission('build', response)).toEqual({
      kind: 'code-generation',
      codeGenerationId: 'codegen-1',
      jobId: 'codegen-job-1',
      stream,
    });
  });

  test('falls back to the code generation job id when build mode omits the top-level job id', () => {
    const response = respond({ codeGeneration }, 'Code generation queued.');

    expect(resolvePlanSubmission('build', response)).toEqual({
      kind: 'code-generation',
      codeGenerationId: 'codegen-1',
      jobId: 'codegen-job-1',
      stream: null,
    });
  });

  test('reports an error when build mode answers without a code generation', () => {
    const response = respond({ planId: 'plan-1' }, 'Code generation queued.');

    expect(resolvePlanSubmission('build', response)).toEqual({
      kind: 'error',
      message: 'Unable to start code generation.',
    });
  });

  test('follows the plan and its stream in plan mode', () => {
    const response = respond({ plan, jobId: 'plan-job-1', stream }, 'Plan generation queued.');

    expect(resolvePlanSubmission('plan', response)).toEqual({
      kind: 'plan',
      planId: 'plan-1',
      jobId: 'plan-job-1',
      stream,
    });
  });

  test('reports the server message when plan mode answers without a plan', () => {
    const response = respond({ plan: null }, 'Plan quota reached.');

    expect(resolvePlanSubmission('plan', response)).toEqual({
      kind: 'error',
      message: 'Plan quota reached.',
    });
  });
});
