/** Payload, turn and job-context builders shared by the spec 06 tests. Imports no code under test. */

/** Payload, turn and job-context builders shared by the spec 06 tests. Imports no code under test. */
/** Payload, turn and job-context builders shared by the spec 06 tests. Imports no code under test. */
/** Payload, turn and job-context builders shared by the spec 06 tests. Imports no code under test. */
import type { CodegenCreateJobPayload, RetrievedComponent, TurnStatus } from '@repo/shared-types';
import type { JobHandlerContext } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';
import type { TurnRecord } from 'code-generation-worker/src/features/turns/turn-repository.ts';

export const TEST_CODEGEN_MODEL = 'test/codegen-model';
export const TEST_FALLBACK_MODEL = 'test/fallback-model';
export const TEST_WORKER_NAME = 'codegen-test-worker-1';
export const TEST_JOB_ID = 'job-create-1';

export function buildCreateJobPayload(
  overrides: Partial<CodegenCreateJobPayload> = {}
): CodegenCreateJobPayload {
  return {
    kind: 'codegen.create',
    projectId: 'project-1',
    threadId: 'thread-1',
    turnId: 'turn-1',
    codeGenerationId: 'code-generation-1',
    planId: 'plan-1',
    userId: 'user-1',
    prompt: 'Build a landing page for a pet adoption shelter',
    techStack: 'reactjs',
    mode: 'build',
    generatedPlan: {
      title: 'Pet adoption plan',
      summary: 'A friendly landing page that helps people adopt pets.',
      sections: [{ title: 'Hero', items: ['Headline', 'Call to action'] }],
    },
    queryMeaning: {
      intent: 'landing_page',
      conciseSummary: 'Pet adoption landing page',
      enhancedPrompt: 'A warm landing page for a pet adoption shelter',
      targetAudience: 'Families looking to adopt',
      requestedOutcome: 'More adoptions',
      constraints: [],
      assumptions: [],
      missingContext: [],
    },
    ...overrides,
  };
}

/** A ranked library component as the plan worker stores it, full source included. */
export function buildLibraryComponent(
  overrides: Partial<RetrievedComponent> = {}
): RetrievedComponent {
  return {
    componentType: 'HeroSection',
    category: 'Components',
    title: 'Floating icons hero',
    source: 'Components/HeroSection/1.md',
    similarity: 0.82,
    impactWeight: 1,
    score: 0.82,
    priority: 1,
    excerpt: 'A hero with floating icons',
    content: '```tsx\nexport function FloatingIconsHero() { return <section />; }\n```',
    ...overrides,
  };
}

export function buildTurnRecord(
  payload: CodegenCreateJobPayload,
  status: TurnStatus,
  overrides: Partial<TurnRecord> = {}
): TurnRecord {
  const createdAt = new Date('2026-01-01T00:00:00.000Z');
  return {
    id: payload.turnId,
    projectId: payload.projectId,
    threadId: payload.threadId,
    userId: payload.userId,
    kind: 'create',
    status,
    jobId: TEST_JOB_ID,
    userMessage: payload.prompt,
    assistantSummary: null,
    planId: payload.planId,
    codeGenerationId: payload.codeGenerationId,
    baseRevisionId: null,
    resultRevisionId: null,
    parentTurnId: null,
    repairAttempt: 0,
    turnXmlKey: null,
    failureReason: null,
    errorMessage: null,
    startedAt: status === 'queued' ? null : createdAt,
    completedAt: null,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
}

export function buildJobHandlerContext(): JobHandlerContext {
  return {
    jobId: TEST_JOB_ID,
    workerName: TEST_WORKER_NAME,
    attempt: 1,
    extendLease: async () => undefined,
  };
}
