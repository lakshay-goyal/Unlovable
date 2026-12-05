import {
  meaningMetadataSchema,
  meaningModelOutputSchema,
  meaningSchema,
} from '@repo/validation-schemas';

import {
  assertOpenRouterConfigured,
  createQueryModel,
  extractTextFromModelMessage,
  parseJsonObject,
} from './openrouter-prompt-analysis-model';

import type { QueryMeaning } from '@repo/shared-types';
import type { EnhancedPromptState } from '@repo/shared-types/plan-generation-worker/features/plans/prompt-analysis/plan-prompt-analysis-state';

const ENHANCED_PROMPT_SYSTEM_PROMPT =
  "You rewrite user prompts into richer generation briefs for a website, web app, and UI generation service. Output ONLY the enhanced prompt text. Do not return JSON, markdown fences, labels, or commentary. Preserve the user's intent and add only reasonable context from the selected tech stack and mode. Keep it under 250 words.";

const MEANING_SYSTEM_PROMPT =
  'You extract structured metadata for a website, web app, and UI generation service. Return strict JSON only with intent, conciseSummary, targetAudience, requestedOutcome, constraints, assumptions, and missingContext. Do not rewrite the enhanced prompt.';

function createEnhancedPromptMessages(state: EnhancedPromptState) {
  return [
    { role: 'system' as const, content: ENHANCED_PROMPT_SYSTEM_PROMPT },
    {
      role: 'user' as const,
      content: JSON.stringify({
        query: state.query,
        normalizedQuery: state.validation?.normalizedQuery ?? state.query,
        techStack: state.techStack,
        mode: state.mode,
      }),
    },
  ];
}

function createMeaningUserPayload(state: EnhancedPromptState, enhancedPrompt: string) {
  return JSON.stringify({
    query: state.query,
    normalizedQuery: state.validation?.normalizedQuery ?? state.query,
    techStack: state.techStack,
    mode: state.mode,
    enhancedPrompt,
  });
}

/**
 * Stream the enhanced prompt from the model, invoking {@link onDelta} for each
 * chunk. Returns the trimmed, accumulated prompt.
 */
export async function streamPlanEnhancedPrompt(
  state: EnhancedPromptState,
  onDelta?: (delta: string) => void | Promise<void>
) {
  assertOpenRouterConfigured();

  const model = createQueryModel();
  let enhancedPrompt = '';

  const stream = await model.stream(createEnhancedPromptMessages(state));

  for await (const chunk of stream) {
    const delta = extractTextFromModelMessage(chunk);

    if (!delta) {
      continue;
    }

    enhancedPrompt += delta;

    if (onDelta) {
      await onDelta(delta);
    }
  }

  const trimmedPrompt = enhancedPrompt.trim();

  if (!trimmedPrompt) {
    throw new Error('Query meaning extraction did not return an enhanced prompt.');
  }

  return trimmedPrompt;
}

/** Second attempt at meaning extraction using a JSON-object response format. */
async function buildQueryMeaningFromEnhancedPromptWithRepair(
  state: EnhancedPromptState,
  enhancedPrompt: string,
  failedOutputMessage: string
): Promise<QueryMeaning> {
  const model = createQueryModel();
  const message = await model.invoke(
    [
      { role: 'system', content: MEANING_SYSTEM_PROMPT },
      { role: 'user', content: createMeaningUserPayload(state, enhancedPrompt) },
      {
        role: 'user',
        content: JSON.stringify({
          correction:
            'The previous response did not match the required schema. Return only the required meaning metadata JSON object now.',
          previousFailure: failedOutputMessage.slice(0, 2_000),
        }),
      },
    ],
    {
      response_format: { type: 'json_object' },
    }
  );
  const parsed = parseJsonObject(extractTextFromModelMessage(message));

  return meaningSchema.parse({
    ...meaningMetadataSchema.parse(parsed),
    enhancedPrompt,
  });
}

/**
 * Extract structured meaning metadata for the given enhanced prompt. Falls back
 * to a repair pass if the structured output cannot be parsed.
 */
export async function buildQueryMeaningFromEnhancedPrompt(
  state: EnhancedPromptState,
  enhancedPrompt: string
): Promise<QueryMeaning> {
  const model = createQueryModel().withStructuredOutput(meaningModelOutputSchema, {
    method: 'jsonMode',
  });

  try {
    const meaning = await model.invoke([
      { role: 'system', content: MEANING_SYSTEM_PROMPT },
      { role: 'user', content: createMeaningUserPayload(state, enhancedPrompt) },
    ]);

    return meaningSchema.parse({
      ...meaning,
      enhancedPrompt,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Query meaning extraction failed.';

    if (message.includes('Failed to parse') || message.includes('OUTPUT_PARSING_FAILURE')) {
      return buildQueryMeaningFromEnhancedPromptWithRepair(state, enhancedPrompt, message);
    }

    throw error;
  }
}
