import { INVALID_QUERY_MESSAGE } from '@repo/utils/config/plan-generation';
import { validationSchema, type RawValidation } from '@repo/validation-schemas';

import {
  assertOpenRouterConfigured,
  assertQuerySize,
  createQueryModel,
} from './openrouter-prompt-analysis-model';

import type { QueryState, QueryStateUpdate } from './plan-prompt-analysis-state';
import type { QueryValidationResult } from '@repo/shared-types';

const VALIDATION_SYSTEM_PROMPT =
  'You validate user prompts for a website, web app, and UI generation service. Return strict JSON with status, isValid, confidence, reason, normalizedQuery, and rejectedCategories. Set status to "valid" and isValid to the JSON boolean true when accepting a query. Set status to "invalid" and isValid to the JSON boolean false when rejecting it. A valid query asks to create, plan, design, build, clone, improve, or implement a website, landing page, web app, frontend UI, screen, page, component, dashboard, form, layout, design system, or user-facing web workflow. Accept short descriptions that clearly imply a website or UI, such as "portfolio website", "SaaS dashboard", or "login page", with or without a verb. Reject empty, nonsensical, purely conversational, abusive, unsafe, illegal, credential-seeking, backend-only, infrastructure-only, mobile-only, or unrelated prompts.';

/** Build the standard "invalid query" result. */
function createInvalidValidation(
  query: string,
  reason = INVALID_QUERY_MESSAGE
): QueryValidationResult {
  return {
    status: 'invalid',
    isValid: false,
    confidence: 0.8,
    reason,
    normalizedQuery: query.slice(0, 1_000) || 'Invalid query',
    rejectedCategories: ['invalid-query'],
  };
}

/** Build a "valid query" result used as a heuristic fallback. */
function createValidValidation(query: string): QueryValidationResult {
  return {
    status: 'valid',
    isValid: true,
    confidence: 0.8,
    reason: 'The query is valid for website, web app, or UI generation.',
    normalizedQuery: query.slice(0, 1_000),
    rejectedCategories: [],
  };
}

/**
 * Heuristic backstop: detect an action verb paired with a web/UI noun, used
 * when the model output is unparseable or omits a status.
 */
function isClearlyWebUiGenerationQuery(query: string) {
  const normalizedQuery = query.toLowerCase();
  const actionPattern =
    /\b(build|create|make|generate|design|implement|develop|clone|improve|redesign|plan)\b/;
  const webUiPattern =
    /\b(website|web\s*site|web\s*app|landing\s*page|homepage|frontend|front-end|ui|user\s*interface|screen|page|component|dashboard|form|layout|ecommerce|e-commerce|storefront|portfolio|saas|admin\s*panel|design\s*system)\b/;

  return actionPattern.test(normalizedQuery) && webUiPattern.test(normalizedQuery);
}

/** Coerce a loose LLM validation reply into a definitive result. */
function normalizeValidationResult(query: string, raw: RawValidation): QueryValidationResult {
  if (
    raw.status === 'invalid' ||
    raw.status === 'rejected' ||
    raw.isValid === false ||
    raw.isValid === 'invalid' ||
    raw.isValid === 'rejected'
  ) {
    return createInvalidValidation(query);
  }

  const isValid =
    raw.isValid === true ||
    raw.isValid === 'valid' ||
    raw.status === 'valid' ||
    isClearlyWebUiGenerationQuery(query);

  if (!isValid) {
    return createInvalidValidation(query);
  }

  return {
    status: 'valid',
    isValid: true,
    confidence: raw.confidence ?? 0.8,
    reason: raw.reason ?? 'The query is valid for plan generation.',
    normalizedQuery: raw.normalizedQuery ?? query.slice(0, 1_000),
    rejectedCategories: raw.rejectedCategories ?? [],
  };
}

/** LangGraph node: validate the incoming query into a {@link QueryValidationResult}. */
export async function validateQueryNode(state: QueryState): Promise<QueryStateUpdate> {
  assertOpenRouterConfigured();
  assertQuerySize(state.query);

  const model = createQueryModel().withStructuredOutput(validationSchema, {
    method: 'jsonMode',
  });

  let rawValidation: RawValidation;

  try {
    rawValidation = await model.invoke([
      { role: 'system', content: VALIDATION_SYSTEM_PROMPT },
      {
        role: 'user',
        content: JSON.stringify({
          query: state.query,
          techStack: state.techStack,
          mode: state.mode,
        }),
      },
    ]);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Query validation failed.';

    if (message.includes('Failed to parse') || message.includes('OUTPUT_PARSING_FAILURE')) {
      if (isClearlyWebUiGenerationQuery(state.query)) {
        return { validation: createValidValidation(state.query) };
      }

      return { validation: createInvalidValidation(state.query) };
    }

    throw error;
  }

  return { validation: normalizeValidationResult(state.query, rawValidation) };
}
