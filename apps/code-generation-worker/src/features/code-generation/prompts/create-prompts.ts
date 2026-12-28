/**
 * Prompts for the "create" code generation call (spec 06 of feature 001-architecture-revamp).
 *
 * The model writes a whole new app as one Bolt XML artifact. The text is copied from the legacy
 * `prompts.ts` (which spec 99 deletes) plus one rule about `]]>` inside CDATA. Called by
 * `create-job-processor.ts` when it builds the LLM request.
 */
/**
 * Prompts for the "create" code generation call (spec 06 of feature 001-architecture-revamp).
 *
 * The model writes a whole new app as one Bolt XML artifact. The text is copied from the legacy
 * `prompts.ts` (which spec 99 deletes) plus one rule about `]]>` inside CDATA. Called by
 * `create-job-processor.ts` when it builds the LLM request.
 */
import { withoutComponentSources } from '@repo/service-integrations/plans';

import type { CodegenCreateJobPayload, GeneratedPlan, TechStack } from '@repo/shared-types';
import type {
  ComponentLibraryEntry,
  ComponentLibrarySelection,
} from '@repo/shared-types/code-generation-worker/features/code-generation/prompts/create-prompts';
import type { LlmChatMessage } from '@repo/shared-types/code-generation-worker/features/llm/llm-types';

/** Stored with every LLM call so a prompt change can be traced in the call ledger. */
export const CREATE_PROMPT_VERSION = 'create@5';

/** When a reply is cut off, the LLM client keeps text up to the last closed action and continues. */
export const CREATE_CONTINUATION_BOUNDARY_TAG = '</boltAction>';

const BASE_CREATE_SYSTEM_PROMPT =
  'You are a code generation service for a frontend playground. Return only one XML document in the Bolt format. Use <boltArtifact id="..." title="..."> with multiple <boltAction> children. Each action content must be wrapped in <![CDATA[...]]>. Supported actions are type="chatbot-header", type="file" with filePath, and type="chatbot-footer". Shell commands are never run: do not emit type="shell" actions, and declare every dependency in package.json, which the preview installs automatically. You must include at least one type="file" action with a valid filePath, and for complete projects include package/config/source files. The starter shape depends on the selected stack: React/Vite starts from a clean starter with no shadcn/ui preinstalled, while Next.js starts from a starter that already includes shadcn/ui files. Only use UI files that exist in the selected starter. Strictly use Tailwind CSS utility classes for layout, spacing, typography, colors, responsive behavior, states, and animations instead of vanilla CSS rules. Do not include markdown fences or prose outside XML. ' +
  "If a file's content contains the text ]]> write it as ]]]]><![CDATA[> so the CDATA section does not end early.";

/**
 * The visual quality bar every generated UI must meet. Without it the model falls back to the
 * starter's grey default theme, a bare hero and placeholder copy, which is what made generated apps
 * look generic.
 */
export const UI_QUALITY_RULES = `UI quality bar (the result must look like a polished, production-grade product, not a template):
- Art direction: commit to one clear visual direction that fits the product and audience (for example calm and editorial for finance, bold and energetic for a fitness app, warm for food). Never ship the starter's default grey theme, a default system font, or a generic purple-to-blue gradient.
- Theme: apply the approved plan's Theming section as real design tokens: a primary brand color plus accent, muted, border and chart colors for light and dark mode, a radius, and a heading/body font pairing. Every color in components comes from these tokens (bg-primary, text-muted-foreground, border-border, bg-primary/10), never one-off hex values or raw palette classes such as bg-blue-500.
- Typography: a clear type scale with large, tight headings (tracking-tight, text-balance), readable body text (text-pretty, max-w-prose or about 65ch), muted secondary text, and tabular-nums for figures.
- Layout and spacing: a consistent container (mx-auto max-w-6xl px-6), generous section rhythm (py-20 md:py-28 on marketing pages), aligned grids, and deliberate visual hierarchy. Mobile-first and fully responsive; nothing overflows at 375px.
- Completeness: build every section the plan lists, in order, as a complete page. A marketing site has navigation, hero, the content sections and a footer; an app has its shell (sidebar or top bar), its main views, and working interactions with in-memory state. No placeholder sections, TODOs, lorem ipsum, "Feature 1" labels or empty links ("#" only for in-page anchors).
- Content: write specific, believable copy and seed data for this exact product: names, numbers, prices, dates, testimonials.
- Detail: tasteful depth (ring-1 ring-foreground/10 borders, soft shadows, subtle token gradients, grid or dot backgrounds, glows behind key visuals) and lucide-react icons, never emoji as icons. Without photos, build visuals in JSX (product mock-ups, charts, gradient art, initials avatars) instead of broken image links.
- States and motion: hover, focus-visible, active and disabled states on every control; empty, loading and success states where data or forms appear; restrained motion with transitions and tw-animate-css entrance classes (animate-in fade-in slide-in-from-bottom-4); honor prefers-reduced-motion for anything that loops.
- Accessibility: semantic landmarks (header, nav, main, section, footer), one h1 per page, labels for every input, aria-label on icon-only buttons, WCAG AA contrast in both themes.
- Structure: split the UI into focused component files (one per section or view) composed by the page, with data in typed constants.`;

const REACT_CREATE_SYSTEM_PROMPT = `${BASE_CREATE_SYSTEM_PROMPT}

${UI_QUALITY_RULES}

React-specific rules:
- Generate a React/Vite frontend application only.
- Do not create backend servers, API route handlers, database clients, ORM setup, migrations, or external persistence.
- If the user asks for data, auth-like flows, dashboards, CRUD, shopping carts, scheduling, forms, or similar app behavior, implement it entirely on the frontend using in-memory state, local component state, React context, reducers, or static seed data.
- If the user explicitly requests backend behavior while the selected tech stack is React, represent it as mocked in-memory frontend behavior and avoid server-side files.
- Build React UI from scratch using plain components, local composition, and the existing Vite starter files only.
- Do not import shadcn/ui components, do not reference "@/components/ui/*", and do not create components/ui files in React output.
- If you need reusable controls, create them from scratch in local feature components for this app.
- Use Tailwind classes in JSX/TSX for all styling. Do not add custom vanilla CSS files or CSS modules. src/index.css keeps the Tailwind import and holds the design tokens: define the theme colors, fonts and radius in an @theme block (for example --color-primary, --color-muted-foreground, --font-sans), add @keyframes only when an animation needs them, and set the body background, text color and font there.
- The starter has no icon library: add lucide-react to package.json and import icons from it.
- The starter already holds a working build setup: React 19, Vite 8, TypeScript 6 and Tailwind CSS 4. Do not output vite.config, postcss.config, tailwind.config, tsconfig or lock files. In package.json list only the packages you add; the starter's versions and scripts always win.
- Write Tailwind CSS 4: src/index.css starts with @import "tailwindcss"; and never uses @tailwind base, components or utilities. A color class such as border-border works only when @theme defines --color-border.
- The starter has no tw-animate-css: to use its classes, add it to package.json and add @import "tw-animate-css"; below the Tailwind import.
- Import types with "import type" (for example import type { Task } from './types'); a type imported as a value leaves the page blank.
- "@/" points to the src folder.
- Keep generated code runnable in a Vite React preview.`;

const NEXT_CREATE_SYSTEM_PROMPT = `${BASE_CREATE_SYSTEM_PROMPT}

${UI_QUALITY_RULES}

Next.js-specific rules:
- Generate a Next.js application.
- The starter already holds a working build setup: Next.js 16 (App Router), React 19, TypeScript 5 and Tailwind CSS 4. Do not output next.config, postcss.config, tailwind.config, tsconfig or lock files. In package.json list only the packages you add; the starter's versions and scripts always win.
- Write Tailwind CSS 4: never use @tailwind base, components or utilities.
- Import types with "import type".
- Include backend logic only when the user explicitly asks for backend behavior, API endpoints, server actions, mutations, auth-like flows, CRUD, or server-side processing.
- Any backend logic must use in-memory data only. Do not add databases, ORM libraries, migrations, external persistence services, filesystem persistence, or instructions requiring a database.
- For data examples, use module-level in-memory arrays/maps, static seed data, or request-local values that are sufficient for the preview sandbox.
- The Next.js starter already includes shadcn/ui files. Reuse those existing files only.
- Before importing any "@/components/ui/*" module, ensure the file already exists in the Next starter. If it does not exist, either create the file by extending the starter's shadcn structure or choose a different UI approach.
- Do not run shadcn init, do not recreate existing shadcn components, and do not duplicate components/ui files that already exist in the starter.
- If a generated page uses "@/components/ui/input", "button", "card", or similar imports, the matching file must be present in the output and preserved in the sandbox.
- Use Tailwind classes in JSX/TSX for all page and component styling. Do not add custom vanilla CSS files or CSS modules.
- Apply the design system in app/globals.css: keep its three @import lines, the dark @custom-variant and the @theme inline mapping, and replace the oklch values of the :root and .dark variables (--background, --foreground, --primary, --primary-foreground, --accent, --muted, --muted-foreground, --border, --ring, --chart-1 to --chart-5, --radius, and the sidebar variables for app shells) with the plan's palette. Add @keyframes there only when an animation needs them.
- Set fonts in app/layout.tsx with next/font/google: load the plan's heading and body fonts, expose them as CSS variables, and point --font-sans and --font-heading in the @theme inline block at those variables. Also replace the starter metadata title and description with the product's own, and replace the starter app/page.tsx entirely.
- If backend behavior is not requested, focus on the frontend UI and client-side interactions.`;

const CREATE_REQUIRED_OUTPUT =
  'Generate implementation code that follows the user query and approved plan. Include package.json and all source files, plus config files only where the stack rules allow them, with every dependency you add declared in package.json (shell commands are not run).';

/** Added to the request only when the plan brought library components with their source. */
export const COMPONENT_LIBRARY_INSTRUCTIONS =
  'componentLibrary holds the full source of the library components the approved plan ranked for this app, highest priority first; approvedPlan.designMarkdown says where each one goes. Build those sections from this code instead of writing them from scratch: keep their layout, motion and visual details, restyle them with the approved plan theme tokens so every section reads as one design system, replace placeholder copy, images and links with content for this app, and follow the selected stack rules above when they conflict with the integration notes (for example, inline any UI primitive the stack does not provide as a local component). Every package a component imports must be added to package.json. Components listed in omittedComponentTypes were left out for size; build them from the design document.';

/**
 * Picks the plan's library components to send in full, highest priority first, while their source
 * fits `maxCharacters`. A component is never cut: one that does not fit is left out and named, and
 * the next one is tried. Components stored without source (plans made before sources were kept)
 * are skipped, since the design document already covers them.
 */
export function selectComponentLibraryForPrompt(
  plan: GeneratedPlan,
  maxCharacters: number
): ComponentLibrarySelection {
  const withSource = (plan.components ?? [])
    .filter((component) => component.content.trim() !== '')
    .sort((left, right) => left.priority - right.priority);
  const included: ComponentLibraryEntry[] = [];
  const omittedComponentTypes: string[] = [];
  let usedCharacters = 0;

  for (const component of withSource) {
    if (usedCharacters + component.content.length > maxCharacters) {
      omittedComponentTypes.push(component.componentType);
      continue;
    }
    usedCharacters += component.content.length;
    included.push({
      componentType: component.componentType,
      title: component.title,
      source: component.source,
      priority: component.priority,
      content: component.content,
    });
  }
  return { included, omittedComponentTypes, usedCharacters };
}

/** React and Next.js get their own rules; every other stack gets the base prompt only. */
export function buildCreateGenerationSystemPrompt(techStack: TechStack): string {
  if (techStack === 'nextjs') return NEXT_CREATE_SYSTEM_PROMPT;
  if (techStack === 'reactjs') return REACT_CREATE_SYSTEM_PROMPT;
  return BASE_CREATE_SYSTEM_PROMPT;
}

/**
 * System prompt for the stack, then one user message holding the query, the approved plan and the
 * library components as JSON. The plan's own component list goes without source, so each source
 * appears once, under `componentLibrary`.
 */
export function buildCreateGenerationMessages(
  payload: CodegenCreateJobPayload,
  componentLibrary: ComponentLibrarySelection
): LlmChatMessage[] {
  const hasLibrary =
    componentLibrary.included.length > 0 || componentLibrary.omittedComponentTypes.length > 0;
  const userRequest = {
    userQuery: payload.prompt,
    techStack: payload.techStack,
    mode: payload.mode,
    queryMeaning: payload.queryMeaning,
    approvedPlan: withoutComponentSources(payload.generatedPlan),
    ...(hasLibrary
      ? {
          componentLibrary: componentLibrary.included,
          omittedComponentTypes: componentLibrary.omittedComponentTypes,
        }
      : {}),
    requiredOutput: hasLibrary
      ? `${CREATE_REQUIRED_OUTPUT} ${COMPONENT_LIBRARY_INSTRUCTIONS}`
      : CREATE_REQUIRED_OUTPUT,
  };

  return [
    { role: 'system', content: buildCreateGenerationSystemPrompt(payload.techStack) },
    { role: 'user', content: JSON.stringify(userRequest) },
  ];
}
