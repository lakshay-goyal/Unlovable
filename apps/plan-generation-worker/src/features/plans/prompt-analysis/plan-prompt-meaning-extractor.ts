import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { ENHANCED_PROMPT_MAX_TOKENS } from '@repo/utils/config/plan-generation';
import {
  clampText,
  ENHANCED_PROMPT_MAX_CHARACTERS,
  MEANING_LIMITS,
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

/**
 * Turns the user's request into a build brief. The brief is what component retrieval and the
 * design document read, so it names pages, sections, real copy, data and a visual direction.
 */
const ENHANCED_PROMPT_SYSTEM_PROMPT = [
  'You are a senior product designer. Rewrite the user request into a precise build brief for an AI that generates polished, production-quality websites, web apps and mobile app UIs.',
  'The input is JSON: query (the user request), normalizedQuery (a cleaned-up restatement), techStack ("nextjs", "reactjs" or "react-native") and mode ("plan" or "build").',
  '',
  'Write the brief as plain sentences grouped into short paragraphs, each starting with its label, in this order:',
  'Product: what is being built, for whom, and the one job it must do well.',
  'Pages and sections: every page, view or screen, and its sections from top to bottom.',
  'Content: real headlines, call-to-action labels, navigation items and believable sample data (names, prices, dates, stats) written for this product.',
  'Features and states: what people can do (search, filter, forms, booking, cart, charts, settings) and the empty, loading, error and success states that matter.',
  'Visual direction: one named art direction, a palette described by colour names, a typography mood, density, corner style and imagery or illustration style.',
  'Layout: how it adapts from phone to desktop; for react-native, the phone screens and native patterns (tab bar, stack navigation, bottom sheets, safe areas).',
  'Accessibility: contrast, focus states, labels and reduced motion.',
  '',
  'Rules:',
  '- Keep every detail the user gave: names, colours, copy, pages, sections, features and data. Never drop or contradict them.',
  '- Fill gaps with specific choices that suit the product and audience instead of asking questions or using vague words like "modern" or "clean" on their own.',
  '- Frontend only unless the user asks for more: realistic seed data stands in for a backend, accounts and payments.',
  '- No code, file paths, library names or install steps.',
  '- Output only the brief: no JSON, markdown headings, bullet symbols, code fences, preamble or sign-off.',
  '- 180 to 350 words.',
].join('\n');

/** Extracts the metadata that steers retrieval and the design step from the finished brief. */
const MEANING_SYSTEM_PROMPT = [
  'You extract structured metadata from a build brief for a service that generates websites, web apps and mobile app UIs. The metadata steers component retrieval and the design document, so be specific to this product, never generic.',
  'The input is JSON: query (the user request), normalizedQuery, techStack, mode and enhancedPrompt (the build brief).',
  '',
  'Return one JSON object with exactly these keys:',
  '- intent: string, at most 12 words, starting with a verb, e.g. "Build a class booking site for a yoga studio".',
  '- conciseSummary: string, one or two sentences (under 400 characters) naming the product, its audience and its main pages or screens.',
  '- targetAudience: string, under 20 words: who will use it.',
  '- requestedOutcome: string, under 25 words: what the finished UI must let them do.',
  '- constraints: array of up to 6 strings, each under 20 words: explicit requirements from the user (stack, pages, sections, colours, copy, features, platform), most important first.',
  '- assumptions: array of up to 6 strings, each under 20 words: choices the brief made to fill gaps.',
  '- missingContext: array of up to 4 strings, each under 20 words: details the user left out that would change the design.',
  '',
  'Use [] for an empty list. Return the JSON object only: no markdown, code fences or commentary. Do not rewrite the brief.',
].join('\n');

const MEANING_REPAIR_INSTRUCTION =
  'The previous reply could not be read. Return only the JSON object with intent, conciseSummary, targetAudience, requestedOutcome, constraints, assumptions and missingContext, keeping every string short and every list within its limit.';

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

  const model = createQueryModel(ENHANCED_PROMPT_MAX_TOKENS);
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

/** Cut an over-long brief to the stored limit, keeping its paragraph breaks. */
function clampBrief(enhancedPrompt: string): string {
  if (enhancedPrompt.length <= ENHANCED_PROMPT_MAX_CHARACTERS) {
    return enhancedPrompt;
  }
  return `${enhancedPrompt.slice(0, ENHANCED_PROMPT_MAX_CHARACTERS - 1).trimEnd()}…`;
}

type MeaningMetadata = Omit<QueryMeaning, 'enhancedPrompt'>;

type MeaningAttempt = { ok: true; metadata: MeaningMetadata } | { ok: false; problem: string };

/** Ask the model for the metadata JSON and read it leniently; never throws on a bad reply. */
async function requestMeaningMetadata(
  messages: { role: 'system' | 'user'; content: string }[]
): Promise<MeaningAttempt> {
  const message = await createQueryModel().invoke(messages, {
    response_format: { type: 'json_object' },
  });

  let raw: unknown;
  try {
    raw = parseJsonObject(extractTextFromModelMessage(message));
  } catch {
    return { ok: false, problem: 'The reply was not a JSON object.' };
  }

  const parsed = meaningModelOutputSchema.safeParse(raw);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join('.')))];
    return { ok: false, problem: `These fields were missing or empty: ${fields.join(', ')}.` };
  }
  return { ok: true, metadata: parsed.data };
}

/**
 * Metadata built from the request itself, used when the model twice fails to return readable
 * metadata. The brief (the part that matters for the design) is already complete by then, so the
 * plan goes on instead of failing over a summary.
 */
function buildFallbackMeaningMetadata(state: EnhancedPromptState): MeaningMetadata {
  const request = state.validation?.normalizedQuery ?? state.query;
  return {
    intent: clampText(request, MEANING_LIMITS.intent),
    conciseSummary: clampText(request, MEANING_LIMITS.conciseSummary),
    targetAudience: 'People who will use this product',
    requestedOutcome: clampText(request, MEANING_LIMITS.requestedOutcome),
    constraints: [],
    assumptions: [],
    missingContext: [],
  };
}

/**
 * Extract structured meaning metadata for the given enhanced prompt. A reply that is too long is
 * clamped by the schema; an unreadable reply gets one repair pass, then falls back to metadata
 * built from the request, so a long or unusual prompt never fails the plan here.
 */
export async function buildQueryMeaningFromEnhancedPrompt(
  state: EnhancedPromptState,
  enhancedPrompt: string
): Promise<QueryMeaning> {
  const baseMessages = [
    { role: 'system' as const, content: MEANING_SYSTEM_PROMPT },
    { role: 'user' as const, content: createMeaningUserPayload(state, enhancedPrompt) },
  ];

  let attempt = await requestMeaningMetadata(baseMessages);

  if (!attempt.ok) {
    logGenerationPipelineEvent('warn', 'worker.meaning.output_unreadable', {
      problem: attempt.problem,
    });
    attempt = await requestMeaningMetadata([
      ...baseMessages,
      {
        role: 'user',
        content: JSON.stringify({
          correction: MEANING_REPAIR_INSTRUCTION,
          previousProblem: attempt.problem,
        }),
      },
    ]);
  }

  let metadata: MeaningMetadata;
  if (attempt.ok) {
    metadata = attempt.metadata;
  } else {
    logGenerationPipelineEvent('warn', 'worker.meaning.fallback_used', {
      problem: attempt.problem,
    });
    metadata = buildFallbackMeaningMetadata(state);
  }

  return meaningSchema.parse({
    ...metadata,
    enhancedPrompt: clampBrief(enhancedPrompt),
  });
}
