import { ChatOpenRouter } from '@langchain/openrouter';
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import type { PlanMode, QueryMeaning, QueryValidationResult, TechStack } from '@repo/types';
import { z } from 'zod';

const defaultModel = 'google/gemini-2.5-flash-lite';
const maxQueryCharacters = Number(process.env.PLAN_QUERY_MAX_CHARACTERS ?? 2_000);

const invalidQueryMessage =
  "The query is not valid. We can't help generate code or a build plan from the provided query.";

const validationSchema = z
  .object({
    status: z.enum(['valid', 'invalid', 'rejected']).optional(),
    isValid: z.boolean().optional(),
    confidence: z.number().min(0).max(1).optional(),
    reason: z.string().min(1).max(400).optional(),
    normalizedQuery: z.string().min(1).max(1_000).optional(),
    rejectedCategories: z.array(z.string().min(1).max(80)).max(8).optional(),
  })
  .passthrough();

const meaningSchema = z.object({
  intent: z.string().min(1).max(160),
  conciseSummary: z.string().min(1).max(500),
  enhancedPrompt: z.string().min(1).max(1_500),
  targetAudience: z.string().min(1).max(160),
  requestedOutcome: z.string().min(1).max(180),
  constraints: z.array(z.string().min(1).max(180)).max(8),
  assumptions: z.array(z.string().min(1).max(180)).max(8),
  missingContext: z.array(z.string().min(1).max(180)).max(8),
});

const StateAnnotation = Annotation.Root({
  query: Annotation<string>,
  techStack: Annotation<TechStack>,
  mode: Annotation<PlanMode>,
  validation: Annotation<QueryValidationResult | undefined>,
  meaning: Annotation<QueryMeaning | undefined>,
});

function createQueryModel() {
  return new ChatOpenRouter({
    model: process.env.OPENROUTER_QUERY_MODEL ?? defaultModel,
    apiKey: process.env.OPENROUTER_API_KEY,
    temperature: 0,
    maxTokens: 600,
    siteName: process.env.OPENROUTER_SITE_NAME ?? 'Unlovable',
    siteUrl: process.env.OPENROUTER_SITE_URL ?? 'https://unlovable.local',
    appCategories: ['programming-app'],
    streamUsage: false,
  });
}

function assertOpenRouterConfigured() {
  if (!process.env.OPENROUTER_API_KEY) {
    throw new Error('OPENROUTER_API_KEY is required for query validation.');
  }
}

function assertQuerySize(query: string) {
  if (query.length > maxQueryCharacters) {
    throw new Error(
      `Prompt is too long for query validation. Limit it to ${maxQueryCharacters} characters.`
    );
  }
}

function createInvalidValidation(
  query: string,
  reason = invalidQueryMessage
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

function isClearlyWebUiGenerationQuery(query: string) {
  const normalizedQuery = query.toLowerCase();
  const actionPattern =
    /\b(build|create|make|generate|design|implement|develop|clone|improve|redesign|plan)\b/;
  const webUiPattern =
    /\b(website|web\s*site|web\s*app|landing\s*page|homepage|frontend|front-end|ui|user\s*interface|screen|page|component|dashboard|form|layout|ecommerce|e-commerce|storefront|portfolio|saas|admin\s*panel|design\s*system)\b/;

  return actionPattern.test(normalizedQuery) && webUiPattern.test(normalizedQuery);
}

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

function normalizeValidationResult(
  query: string,
  raw: z.infer<typeof validationSchema>
): QueryValidationResult {
  const isValid =
    raw.isValid === true ||
    raw.status === 'valid' ||
    (!raw.status && isClearlyWebUiGenerationQuery(query));

  if (!isValid || raw.status === 'rejected') {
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

async function validateQueryNode(
  state: typeof StateAnnotation.State
): Promise<typeof StateAnnotation.Update> {
  assertOpenRouterConfigured();
  assertQuerySize(state.query);

  const model = createQueryModel().withStructuredOutput(validationSchema, {
    method: 'jsonMode',
  });

  let rawValidation: z.infer<typeof validationSchema>;

  try {
    rawValidation = await model.invoke([
      {
        role: 'system',
        content:
          'You validate user prompts for a website, web app, and UI generation service. Return strict JSON only. Use status "valid" or "invalid"; never use "rejected". A valid query asks to create, plan, design, build, clone, improve, or implement a website, landing page, web app, frontend UI, screen, page, component, dashboard, form, layout, design system, or user-facing web workflow. Accept short prompts when they clearly imply a website or UI, for example "portfolio website", "SaaS dashboard", or "login page". Reject empty, nonsensical, purely conversational, abusive, unsafe, illegal, credential-seeking, backend-only, infrastructure-only, mobile-only, or unrelated prompts. Include isValid, confidence, reason, normalizedQuery, and rejectedCategories.',
      },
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

  const validation = normalizeValidationResult(state.query, rawValidation);

  return { validation };
}

function getMessageText(message: unknown) {
  if (message && typeof message === 'object' && 'content' in message) {
    const content = (message as { content: unknown }).content;

    if (typeof content === 'string') {
      return content;
    }

    if (Array.isArray(content)) {
      return content
        .map((part) => {
          if (typeof part === 'string') {
            return part;
          }

          if (
            part &&
            typeof part === 'object' &&
            'text' in part &&
            typeof (part as { text: unknown }).text === 'string'
          ) {
            return (part as { text: string }).text;
          }

          return '';
        })
        .join('');
    }
  }

  return '';
}

function parseJsonObject(text: string) {
  const trimmed = text.trim();
  const jsonMatch = trimmed.match(/\{[\s\S]*\}/);

  if (!jsonMatch) {
    throw new Error('LLM did not return a JSON object.');
  }

  return JSON.parse(jsonMatch[0]) as unknown;
}

function createEnhancedPromptMessages(state: typeof StateAnnotation.State) {
  return [
    {
      role: 'system' as const,
      content:
        "You rewrite user prompts into richer generation briefs for a website, web app, and UI generation service. Output ONLY the enhanced prompt text. Do not return JSON, markdown fences, labels, or commentary. Preserve the user's intent and add only reasonable context from the selected tech stack and mode.",
    },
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

export async function streamPlanEnhancedPrompt(
  state: Pick<typeof StateAnnotation.State, 'query' | 'techStack' | 'mode' | 'validation'>,
  onDelta?: (delta: string) => void | Promise<void>
) {
  assertOpenRouterConfigured();

  const model = createQueryModel();
  let enhancedPrompt = '';

  const stream = await model.stream(
    createEnhancedPromptMessages(state as typeof StateAnnotation.State)
  );

  for await (const chunk of stream) {
    const delta = getMessageText(chunk);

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

async function buildQueryMeaningFromEnhancedPrompt(
  state: typeof StateAnnotation.State,
  enhancedPrompt: string
): Promise<QueryMeaning> {
  const model = createQueryModel().withStructuredOutput(
    meaningSchema.omit({ enhancedPrompt: true }).extend({
      enhancedPrompt: z.string().optional(),
    }),
    {
      method: 'jsonMode',
    }
  );

  try {
    const meaning = await model.invoke([
      {
        role: 'system',
        content:
          'You extract structured metadata for a website, web app, and UI generation service. Return strict JSON only with intent, conciseSummary, targetAudience, requestedOutcome, constraints, assumptions, and missingContext. Do not rewrite the enhanced prompt.',
      },
      {
        role: 'user',
        content: JSON.stringify({
          query: state.query,
          normalizedQuery: state.validation?.normalizedQuery ?? state.query,
          techStack: state.techStack,
          mode: state.mode,
          enhancedPrompt,
        }),
      },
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

async function buildQueryMeaningFromEnhancedPromptWithRepair(
  state: typeof StateAnnotation.State,
  enhancedPrompt: string,
  failedOutputMessage: string
) {
  const model = createQueryModel();
  const message = await model.invoke(
    [
      {
        role: 'system',
        content:
          'You extract structured metadata for a website, web app, and UI generation service. Return strict JSON only with intent, conciseSummary, targetAudience, requestedOutcome, constraints, assumptions, and missingContext. Do not rewrite the enhanced prompt.',
      },
      {
        role: 'user',
        content: JSON.stringify({
          query: state.query,
          normalizedQuery: state.validation?.normalizedQuery ?? state.query,
          techStack: state.techStack,
          mode: state.mode,
          enhancedPrompt,
        }),
      },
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
  const parsed = parseJsonObject(getMessageText(message));

  return meaningSchema.parse({
    ...meaningSchema.omit({ enhancedPrompt: true }).parse(parsed),
    enhancedPrompt,
  });
}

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

  return buildQueryMeaningFromEnhancedPrompt(
    {
      ...state,
      meaning: undefined,
    },
    enhancedPrompt
  );
}

async function extractMeaningNode(
  state: typeof StateAnnotation.State
): Promise<typeof StateAnnotation.Update> {
  return {
    meaning: await buildQueryMeaningFromEnhancedPrompt(
      state,
      await streamPlanEnhancedPrompt(state)
    ),
  };
}

function routeAfterValidation(state: typeof StateAnnotation.State) {
  return state.validation?.isValid ? 'extract_meaning' : END;
}

const queryIntelligenceGraph = new StateGraph(StateAnnotation)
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
