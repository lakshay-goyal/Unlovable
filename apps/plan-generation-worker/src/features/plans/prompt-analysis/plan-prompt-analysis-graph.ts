import { END, START, StateGraph } from '@langchain/langgraph';

import {
  PlanQueryAnalysisStateAnnotation,
  type QueryState,
  type QueryStateUpdate,
} from './plan-prompt-analysis-state';
import {
  buildQueryMeaningFromEnhancedPrompt,
  streamPlanEnhancedPrompt,
} from './plan-prompt-meaning-extractor';
import { validateQueryNode } from './plan-prompt-validation';

import type { PlanMode, TechStack } from '@repo/shared-types';

/** LangGraph node: stream the enhanced prompt then extract meaning metadata. */
async function extractMeaningNode(state: QueryState): Promise<QueryStateUpdate> {
  return {
    meaning: await buildQueryMeaningFromEnhancedPrompt(
      state,
      await streamPlanEnhancedPrompt(state)
    ),
  };
}

/** Skip meaning extraction when the query is invalid. */
function routeAfterValidation(state: QueryState) {
  return state.validation?.isValid ? 'extract_meaning' : END;
}

const queryIntelligenceGraph = new StateGraph(PlanQueryAnalysisStateAnnotation)
  .addNode('validate_query', validateQueryNode, {
    retryPolicy: { maxAttempts: 2 },
  })
  .addNode('extract_meaning', extractMeaningNode, {
    retryPolicy: { maxAttempts: 2 },
  })
  .addEdge(START, 'validate_query')
  .addConditionalEdges('validate_query', routeAfterValidation)
  .addEdge('extract_meaning', END)
  .compile();

/** Run the full validate → extract-meaning pipeline as a single graph invocation. */
export async function analyzePlanQuery(input: {
  query: string;
  techStack: TechStack;
  mode: PlanMode;
}) {
  return queryIntelligenceGraph.invoke({
    query: input.query,
    techStack: input.techStack,
    mode: input.mode,
  });
}
