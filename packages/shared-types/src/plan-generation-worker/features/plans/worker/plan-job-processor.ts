import type { PlanJobRepository } from './plan-job-repository';
import type { Clock } from '../../../../durable-job-runtime/queue/job-queue-types';
import type {
  GeneratedPlan,
  PlanMode,
  PlanStreamEvent,
  QueryMeaning,
  QueryValidationResult,
  TechStack,
} from '../../../../index';
import type { DesignPlanCallbacks } from '../design-plan-generation/index';

export type PlanJobOutcome = 'completed' | 'completed_invalid_query' | 'failed' | 'replay_skipped';
export type PlanStageFunctions = {
  validatePlanQuery(input: {
    query: string;
    techStack: TechStack;
    mode: PlanMode;
  }): Promise<QueryValidationResult>;
  extractPlanQueryMeaning(input: {
    query: string;
    techStack: TechStack;
    mode: PlanMode;
    validation: QueryValidationResult;
    onEnhancedPromptDelta?: (delta: string) => void | Promise<void>;
  }): Promise<QueryMeaning>;
  buildDesignPlan(input: {
    meaning: QueryMeaning;
    techStack: TechStack;
    mode: PlanMode;
    callbacks?: DesignPlanCallbacks;
  }): Promise<GeneratedPlan>;
};
export type PlanJobDependencies = {
  repository: PlanJobRepository;
  publishEvent(this: void, event: PlanStreamEvent): Promise<void>;
  stages: PlanStageFunctions;
  clock: Clock;
};
export type LoadPlanJobDependencies = () => Promise<PlanJobDependencies>;
