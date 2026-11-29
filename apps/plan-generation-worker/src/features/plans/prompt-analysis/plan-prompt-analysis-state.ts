import { Annotation } from '@langchain/langgraph';

import type { PlanMode, QueryMeaning, QueryValidationResult, TechStack } from '@repo/shared-types';

export type {
  QueryState,
  QueryStateUpdate,
} from '@repo/shared-types/plan-generation-worker/features/plans/prompt-analysis/plan-prompt-analysis-state';

/**
 * Shared LangGraph state for the query-intelligence pipeline. Both the
 * validation and meaning-extraction nodes read/write this single shape.
 */
export const PlanQueryAnalysisStateAnnotation = Annotation.Root({
  query: Annotation<string>,
  techStack: Annotation<TechStack>,
  mode: Annotation<PlanMode>,
  validation: Annotation<QueryValidationResult | undefined>,
  meaning: Annotation<QueryMeaning | undefined>,
});

/** Full graph state. */

/** Partial update a node may return. */
