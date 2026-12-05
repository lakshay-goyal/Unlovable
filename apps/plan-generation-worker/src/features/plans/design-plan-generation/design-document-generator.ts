import {
  DESIGN_MAX_TOKENS,
  DESIGN_MODEL,
  DESIGN_TEMPERATURE,
  DESIGN_TIMEOUT_MS,
} from '@repo/utils/config/plan-design';
import {
  OPENROUTER_API_KEY,
  OPENROUTER_SITE_NAME,
  OPENROUTER_SITE_URL,
} from '@repo/utils/config/plan-generation';

import {
  assertNormalFinishReason,
  readFinishReason,
} from '../prompt-analysis/model-response-completion-checks';
import {
  extractTextFromModelMessage,
  OpenRouterChatModelWithRequestTimeout,
} from '../prompt-analysis/openrouter-prompt-analysis-model';

import type { RetrievedComponent, TechStack } from '@repo/shared-types';
import type { DesignInput } from '@repo/shared-types/plan-generation-worker/features/plans/design-plan-generation/design-document-generator';

/**
 * Stack scaffold contract. The generated `design.md` must assume this baseline is
 * already in place and MUST NOT emit any setup/install/bootstrap steps for it.
 */
const SCAFFOLD_NOTES: Record<TechStack, string[]> = {
  nextjs: [
    'Target stack: Next.js. The project is ALREADY scaffolded and ready.',
    'Installed and configured: the base Next.js app template, Tailwind CSS, and',
    'the COMPLETE shadcn/ui component library. Every shadcn/ui primitive already',
    'exists at `@/components/ui/*` (button, card, dialog, input, select, tabs,',
    'sheet, dropdown-menu, sidebar, chart, sonner, … the full set). The `cn`',
    'helper is at `@/lib/utils`. Also installed: lucide-react (icons), Radix UI,',
    'recharts, sonner, cmdk, embla-carousel-react, next-themes,',
    'class-variance-authority, clsx, tailwind-merge, tw-animate-css.',
    'Do NOT output any project setup: no `npx shadcn` / shadcn init / shadcn add,',
    'no Tailwind install or config, no template bootstrap. Treat it all as done.',
    'Import existing shadcn/ui primitives instead of redefining them.',
  ],
  reactjs: [
    'Target stack: React (Vite). The project is ALREADY scaffolded and ready.',
    'Installed and configured: the base Vite + React template and Tailwind CSS.',
    'shadcn/ui is NOT pre-installed. For each component, paste its full source',
    'into the project (e.g. `src/components/ui/*`), add the `cn` helper at',
    '`src/lib/utils.ts`, and add only the npm dependencies the code needs',
    '(e.g. the relevant Radix packages, lucide-react, class-variance-authority,',
    'clsx, tailwind-merge, framer-motion). Do NOT output Tailwind setup or',
    'template bootstrap steps — the base template + Tailwind are already done.',
  ],
  'react-native': [
    'Target stack: React Native. The base app template is ALREADY scaffolded.',
    'Adapt the retrieved web components to React Native primitives and styling;',
    'do NOT output template bootstrap or environment setup steps.',
  ],
};

export function buildDesignSystemPrompt(techStack: TechStack): string {
  return [
    'You are a senior product designer and design-system architect for a website,',
    'web app, and UI generation service. You write a single long-format `design.md`',
    "document that fully specifies how to build the user's request with an",
    'exceptional, distinctive, modern UI: the kind of polish people expect from the',
    'best product teams, never a generic template.',
    '',
    'STACK & SCAFFOLD (already in place — never re-specify it):',
    ...SCAFFOLD_NOTES[techStack].map((line) => `  ${line}`),
    '',
    'You are given a ranked set of components retrieved from a curated component',
    'library by cosine similarity (highest priority first), each with its FULL source',
    'markdown. Treat them as the building blocks to assemble. The retrieved',
    'components may carry conflicting theming and fonts; your job is to reconcile',
    'them into ONE coherent design system. The build step receives every retrieved',
    "component's full source separately, so do NOT copy their code into this",
    'document: specify how each one is adapted instead.',
    '',
    'The retrieved set may not cover everything the request needs. Specify the',
    'missing sections anyway (for example a navbar, footer, or an extra app view)',
    'so the result is a complete product, not just the retrieved pieces. Leave out',
    'retrieved components that do not fit the request.',
    '',
    'Ignore any setup/installation instructions embedded inside the retrieved',
    'documents (e.g. "setup project via shadcn CLI", "install Tailwind"); the',
    'scaffold above already covers them.',
    '',
    'Output ONLY GitHub-flavored markdown — no JSON, no code fences around the whole',
    'document, no preamble or sign-off. Use these top-level sections, in order:',
    '',
    '# Design Overview — product intent, audience, the experience in 2-3 sentences.',
    '## Art Direction — one specific visual direction chosen for THIS product and',
    '   audience (name it, e.g. "editorial calm", "bold neo-brutalist", "warm',
    '   artisanal", "precise technical dark"), the mood, and why it fits. Avoid the',
    '   generic defaults: grey-only themes, purple-to-blue gradients, system fonts.',
    '## Design Principles — the visual + UX principles guiding this build',
    '   (hierarchy, contrast, spacing rhythm, responsiveness, WCAG AA accessibility,',
    '   motion restraint).',
    '## Theming — a single coherent system expressing the art direction:',
    '   - Color palette: named tokens with hex values (background, foreground,',
    '     primary, primary-foreground, secondary, accent, muted, muted-foreground,',
    '     border, ring, destructive, chart-1 to chart-5) for light and dark mode.',
    '     The primary color must be a real brand color, not black or grey.',
    '   - Typography: a heading + body pairing from Google Fonts (name both), the',
    '     type scale, weights, and letter-spacing for headings.',
    '   - Radius, spacing rhythm, shadow, and elevation tokens.',
    '## Component Inventory — one subsection per component used, in priority order.',
    '   For each: its role, the shadcn/ui primitive(s) it builds on, and the',
    '   library source it came from (or "new" for sections you added).',
    '## Page Composition — every page or view, section by section, top to bottom,',
    '   with the real copy for each section: headline, supporting line, CTA labels,',
    '   and the specific items (features, plans, stats, testimonials, nav links,',
    '   seed data) the section shows. Write believable content for this product.',
    '## Component Adaptation — for each component, in priority order: its target',
    '   file path, what changes from the library source (copy, data, props, tokens,',
    '   layout tweaks), and short code snippets only for genuinely new parts.',
    '## Interaction & Motion — key states (hover, focus, empty, loading, success),',
    '   transitions, and micro-interactions.',
    '## Implementation Notes — ONLY the extra npm dependencies to add (those not',
    '   already in the scaffold) and any wiring (providers, theme setup, fonts,',
    '   routes) needed. No scaffold/setup/install-CLI commands.',
    '',
    'Be specific and concrete with real token values and real content. Keep every',
    "recommendation grounded in the retrieved components and the user's request.",
  ].join('\n');
}

/** Build a configured OpenRouter chat model for long-format design generation (aborted after DESIGN_TIMEOUT_MS). */
function createDesignModel() {
  return new OpenRouterChatModelWithRequestTimeout(
    {
      model: DESIGN_MODEL,
      apiKey: OPENROUTER_API_KEY,
      temperature: DESIGN_TEMPERATURE,
      maxTokens: DESIGN_MAX_TOKENS,
      siteName: OPENROUTER_SITE_NAME,
      siteUrl: OPENROUTER_SITE_URL,
      appCategories: ['programming-app'],
      streamUsage: false,
      // LangChain's own retry would multiply the wait; retries belong to the durable queue.
      maxRetries: 1,
    },
    DESIGN_TIMEOUT_MS
  );
}

/** Model-friendly view of a retrieved component, carrying its full source code. */
function describeComponent(component: RetrievedComponent) {
  return {
    priority: component.priority,
    componentType: component.componentType,
    title: component.title,
    source: component.source,
    similarity: Number(component.similarity.toFixed(4)),
    impactWeight: component.impactWeight,
    // Full source markdown (real component code) so the model emits code, not commands.
    content: component.content || component.excerpt,
  };
}

function createDesignUserPayload(input: DesignInput) {
  return JSON.stringify({
    techStack: input.techStack,
    mode: input.mode,
    intent: input.meaning.intent,
    conciseSummary: input.meaning.conciseSummary,
    requestedOutcome: input.meaning.requestedOutcome,
    targetAudience: input.meaning.targetAudience,
    constraints: input.meaning.constraints,
    assumptions: input.meaning.assumptions,
    enhancedPrompt: input.meaning.enhancedPrompt,
    rankedComponents: input.components.map(describeComponent),
  });
}

/**
 * Stream the long-format `design.md` from the model, invoking {@link onDelta}
 * for each chunk. Returns the trimmed, accumulated markdown.
 */
export async function streamDesignDocument(
  input: DesignInput,
  onDelta?: (delta: string) => void | Promise<void>
): Promise<string> {
  if (!OPENROUTER_API_KEY) {
    throw new Error('OPENROUTER_API_KEY is required to generate the design document.');
  }

  const model = createDesignModel();
  let markdown = '';
  let finishReason: string | null = null;

  const stream = await model.stream([
    { role: 'system', content: buildDesignSystemPrompt(input.techStack) },
    { role: 'user', content: createDesignUserPayload(input) },
  ]);

  for await (const chunk of stream) {
    finishReason = readFinishReason(chunk) ?? finishReason;
    const delta = extractTextFromModelMessage(chunk);

    if (!delta) {
      continue;
    }

    markdown += delta;

    if (onDelta) {
      await onDelta(delta);
    }
  }

  // A design.md cut off at the token limit is incomplete: fail rather than save half a plan.
  assertNormalFinishReason(finishReason);

  const trimmed = markdown.trim();

  if (!trimmed) {
    throw new Error('Design document generation returned no content.');
  }

  return trimmed;
}
