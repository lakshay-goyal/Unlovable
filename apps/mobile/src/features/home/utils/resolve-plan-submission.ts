import type { PlanCreationResponse } from '@repo/backend-api-client';
import type { BuildMode } from '@repo/client-state';

// Build mode skips plan generation: the backend queues a code generation and answers
// without a plan, so the client follows the code generation instead of a plan.
export function resolvePlanSubmission(mode: BuildMode, response: PlanCreationResponse) {
  const { data } = response;

  if (mode === 'build') {
    const codeGenerationId = data.codeGeneration?.id;

    if (!codeGenerationId) {
      return { kind: 'error', message: 'Unable to start code generation.' } as const;
    }

    return {
      kind: 'code-generation',
      codeGenerationId,
      jobId: data.jobId ?? data.codeGeneration?.jobId ?? null,
      stream: data.stream?.url ? data.stream : null,
    } as const;
  }

  const planId = data.plan?.id;

  if (!planId) {
    return { kind: 'error', message: response.message ?? 'Unable to create your plan.' } as const;
  }

  return {
    kind: 'plan',
    planId,
    jobId: data.jobId ?? null,
    stream: data.stream?.url ? data.stream : null,
  } as const;
}
