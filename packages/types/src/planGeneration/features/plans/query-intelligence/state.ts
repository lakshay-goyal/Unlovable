import type { PlanMode, QueryMeaning, QueryValidationResult, TechStack } from '../../../../index';

export type QueryState = {
  query: string;
  techStack: TechStack;
  mode: PlanMode;
  validation: QueryValidationResult | undefined;
  meaning: QueryMeaning | undefined;
};
export type QueryStateUpdate = Partial<QueryState>;
export type EnhancedPromptState = Pick<QueryState, 'query' | 'techStack' | 'mode' | 'validation'>;
