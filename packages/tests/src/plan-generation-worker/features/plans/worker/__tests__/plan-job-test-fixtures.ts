import { FakeClock } from '../../../../../durable-job-runtime/testing';

import { InMemoryPlanJobRepository } from './in-memory-plan-job-repository';

import type {
  GeneratedPlan,
  PlanStreamEvent,
  PlanWorkerJob,
  QueryMeaning,
  QueryValidationResult,
} from '@repo/service-integrations/plans';
import type {
  PlanJobDependencies,
  PlanStageFunctions,
} from 'plan-generation-worker/src/features/plans/worker/plan-job-processor.ts';

export const VALID_QUERY_VALIDATION: QueryValidationResult = {
  status: 'valid',
  isValid: true,
  confidence: 0.95,
  reason: 'A buildable web app request.',
  normalizedQuery: 'Build a todo app',
  rejectedCategories: [],
};

export const INVALID_QUERY_VALIDATION: QueryValidationResult = {
  status: 'invalid',
  isValid: false,
  confidence: 0.9,
  reason: 'Not a software request.',
  normalizedQuery: 'What is the weather?',
  rejectedCategories: ['off_topic'],
};

export const QUERY_MEANING: QueryMeaning = {
  intent: 'build_app',
  conciseSummary: 'A todo app',
  enhancedPrompt: 'Build a todo app with lists and due dates.',
  targetAudience: 'Individuals',
  requestedOutcome: 'A working todo app',
  constraints: [],
  assumptions: [],
  missingContext: [],
};

export const GENERATED_PLAN: GeneratedPlan = {
  title: 'Todo app',
  summary: 'A small todo app.',
  sections: [{ title: 'Pages', items: ['Home'] }],
  components: [],
  designMarkdown: '# Todo app design',
};

export function makePlanWorkerJob(overrides: Partial<PlanWorkerJob> = {}): PlanWorkerJob {
  return {
    jobId: 'job-1',
    planId: 'plan-1',
    userId: 'user-1',
    prompt: 'Build a todo app',
    techStack: 'reactjs',
    mode: 'build',
    createdAt: '2026-11-28T09:00:00.000Z',
    workerId: 'plan-worker-1',
    assignedAt: '2026-11-28T09:00:01.000Z',
    ...overrides,
  };
}

/** Stage fakes that succeed without any LLM, Qdrant or network call. */
export function makeSucceedingStages(
  overrides: Partial<PlanStageFunctions> = {}
): PlanStageFunctions {
  return {
    validatePlanQuery: async () => VALID_QUERY_VALIDATION,
    extractPlanQueryMeaning: async () => QUERY_MEANING,
    buildDesignPlan: async () => GENERATED_PLAN,
    ...overrides,
  };
}

export type PlanJobTestHarness = {
  repository: InMemoryPlanJobRepository;
  publishedEvents: PlanStreamEvent[];
  clock: FakeClock;
  dependencies: PlanJobDependencies;
};

export function createPlanJobTestHarness(
  stages: PlanStageFunctions = makeSucceedingStages()
): PlanJobTestHarness {
  const repository = new InMemoryPlanJobRepository();
  const publishedEvents: PlanStreamEvent[] = [];
  const clock = new FakeClock(new Date('2026-11-28T10:00:00.000Z'));
  const dependencies: PlanJobDependencies = {
    repository,
    publishEvent: async (event) => {
      publishedEvents.push(event);
    },
    stages,
    clock,
  };
  return { repository, publishedEvents, clock, dependencies };
}

export function eventTypes(events: PlanStreamEvent[]): string[] {
  return events.map((event) => event.type);
}
