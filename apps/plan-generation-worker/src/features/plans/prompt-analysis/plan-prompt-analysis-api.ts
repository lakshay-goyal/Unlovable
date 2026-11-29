import {
  buildQueryMeaningFromEnhancedPrompt,
  streamPlanEnhancedPrompt,
} from './plan-prompt-meaning-extractor';
import { validateQueryNode } from './plan-prompt-validation';

import type { PlanMode, QueryValidationResult, TechStack } from '@repo/shared-types';

/** Validate a single query directly (without running the whole graph). */
export async function validatePlanQuery(input: {
  query: string;
  techStack: TechStack;
  mode: PlanMode;
}): Promise<QueryValidationResult> {
  const result = await validateQueryNode({
    query: input.query,
    techStack: input.techStack,
    mode: input.mode,
    validation: undefined,
    meaning: undefined,
  });

  if (!result.validation) {
    throw new Error('Query validation did not return a result.');
  }

  return result.validation;
}

/**
 * Stream the enhanced prompt then resolve full meaning metadata for an already
 * validated query. Deltas surface live via {@link input.onEnhancedPromptDelta}.
 */
export async function extractPlanQueryMeaning(input: {
  query: string;
  techStack: TechStack;
  mode: PlanMode;
  validation: QueryValidationResult;
  onEnhancedPromptDelta?: (delta: string) => void | Promise<void>;
}) {
  const state = {
    query: input.query,
    techStack: input.techStack,
    mode: input.mode,
    validation: input.validation,
  };

  const enhancedPrompt = await streamPlanEnhancedPrompt(state, input.onEnhancedPromptDelta);

  return buildQueryMeaningFromEnhancedPrompt(state, enhancedPrompt);
}
