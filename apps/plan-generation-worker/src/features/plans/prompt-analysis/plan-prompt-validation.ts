import { validationSchema, type RawValidation } from '@repo/validation-schemas';

import {
  assertOpenRouterConfigured,
  assertQuerySize,
  createQueryModel,
  extractTextFromModelMessage,
  parseJsonObject,
} from './openrouter-prompt-analysis-model';
import { decideQueryValidation } from './plan-prompt-validation-verdict';

import type { QueryState, QueryStateUpdate } from './plan-prompt-analysis-state';

const VALIDATION_SYSTEM_PROMPT = [
  'You validate user prompts for a service that generates websites, web apps, and user interfaces.',
  'Return one strict JSON object with: status ("valid" or "invalid"), isValid (JSON boolean), confidence (0 to 1), reason, normalizedQuery, and rejectedCategories (array of short strings, empty when valid).',
  'normalizedQuery restates the request in clean, plain English in at most 80 words: fix typos, keep every product name, feature, page, color and piece of copy the user gave, and drop filler. Keep reason to one short sentence.',
  'Be generous: when in doubt, accept. Long, detailed prompts that describe sections, colors, copy and features are valid; length is never a reason to reject.',
  'Users usually describe what they want rather than give a command, so a prompt does NOT need a verb such as "build" or "create".',
  'Accept any prompt that describes, names, or implies a website, landing page, web app, app, SaaS product, dashboard, admin panel, store, blog, portfolio, tool, tracker, clone of a known product, page, screen, component, form, layout, design system, or user-facing workflow.',
  'Treat "app" as a web app unless the prompt explicitly asks for native-only iOS or Android code. Feature lists and descriptions are valid on their own.',
  'Examples of VALID prompts: "A SaaS analytics dashboard with KPI cards, revenue charts and a team activity feed", "portfolio website", "recipe sharing app with user profiles", "Airbnb clone", "login page", "a pricing section with three tiers", "something like Notion but for students".',
  'Reject only prompts that are empty or gibberish, purely conversational or a general question, unrelated to building software with a user interface (for example "write me a poem"), backend-only or infrastructure-only with no UI, or unsafe: abusive, illegal, phishing or credential-harvesting, malware, or sexual content.',
  'When rejecting, put the specific reason in rejectedCategories, e.g. "unsafe", "credential-seeking", "conversational", "unrelated", "backend-only".',
].join(' ');

/** Read the model reply as a raw validation object, or `undefined` when it is not readable JSON. */
function readRawValidation(message: unknown): RawValidation | undefined {
  try {
    const parsed = validationSchema.safeParse(
      parseJsonObject(extractTextFromModelMessage(message))
    );
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** LangGraph node: validate the incoming query into a {@link QueryValidationResult}. */
export async function validateQueryNode(state: QueryState): Promise<QueryStateUpdate> {
  assertOpenRouterConfigured();
  assertQuerySize(state.query);

  // Raw invoke rather than withStructuredOutput: a reply in an unexpected shape must reach the
  // verdict rules below instead of throwing a parse error.
  const message = await createQueryModel().invoke(
    [
      { role: 'system', content: VALIDATION_SYSTEM_PROMPT },
      {
        role: 'user',
        content: JSON.stringify({
          query: state.query,
          techStack: state.techStack,
          mode: state.mode,
        }),
      },
    ],
    { response_format: { type: 'json_object' } }
  );

  const validation = decideQueryValidation(state.query, readRawValidation(message));
  if (!validation) {
    throw new Error('Query validation failed: the model reply had no readable verdict. Try again.');
  }
  return { validation };
}
