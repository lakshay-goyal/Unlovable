import { Annotation } from '@langchain/langgraph';
import type { PlanMode, QueryMeaning, QueryValidationResult, TechStack } from '@repo/types';

/**
 * Shared LangGraph state for the query-intelligence pipeline. Both the
 * validation and meaning-extraction nodes read/write this single shape.
 */
export const StateAnnotation = Annotation.Root({
  query: Annotation<string>,
  techStack: Annotation<TechStack>,
  mode: Annotation<PlanMode>,
  validation: Annotation<QueryValidationResult | undefined>,
  meaning: Annotation<QueryMeaning | undefined>,
});

/** Full graph state. */
export type QueryState = typeof StateAnnotation.State;

/** Partial update a node may return. */
export type QueryStateUpdate = typeof StateAnnotation.Update;
