/**
 * Prompts for the "create" code generation call (spec 06 of feature 001-architecture-revamp).
 *
 * The model writes a whole new app as one Bolt XML artifact. The text is copied from the legacy
 * `prompts.ts` (which spec 99 deletes) plus one rule about `]]>` inside CDATA. Called by
 * `create-job-processor.ts` when it builds the LLM request.
 */
import type { CodegenCreateJobPayload, TechStack } from '@repo/types';
import type { LlmChatMessage } from '@repo/types/codeGeneration/features/llm/llm-types';

/** Stored with every LLM call so a prompt change can be traced in the call ledger. */
export const CREATE_PROMPT_VERSION = 'create@1';

/** When a reply is cut off, the LLM client keeps text up to the last closed action and continues. */
export const CREATE_CONTINUATION_BOUNDARY_TAG = '</boltAction>';

export const BASE_CREATE_SYSTEM_PROMPT =
  'You are a code generation service for a frontend playground. Return only one XML document in the Bolt format. Use <boltArtifact id="..." title="..."> with multiple <boltAction> children. Each action content must be wrapped in <![CDATA[...]]>. Supported actions are type="chatbot-header", type="shell", type="file" with filePath, and type="chatbot-footer". You must include at least one type="file" action with a valid filePath, and for complete projects include package/config/source files. The starter shape depends on the selected stack: React/Vite starts from a clean starter with no shadcn/ui preinstalled, while Next.js starts from a starter that already includes shadcn/ui files. Only use UI files that exist in the selected starter. Strictly use Tailwind CSS utility classes for layout, spacing, typography, colors, responsive behavior, states, and animations instead of vanilla CSS rules. Do not include markdown fences or prose outside XML. ' +
  "If a file's content contains the text ]]> write it as ]]]]><![CDATA[> so the CDATA section does not end early.";

export const REACT_CREATE_SYSTEM_PROMPT = `${BASE_CREATE_SYSTEM_PROMPT}

React-specific rules:
- Generate a React/Vite frontend application only.
- Do not create backend servers, API route handlers, database clients, ORM setup, migrations, or external persistence.
- If the user asks for data, auth-like flows, dashboards, CRUD, shopping carts, scheduling, forms, or similar app behavior, implement it entirely on the frontend using in-memory state, local component state, React context, reducers, or static seed data.
- If the user explicitly requests backend behavior while the selected tech stack is React, represent it as mocked in-memory frontend behavior and avoid server-side files.
- Build React UI from scratch using plain components, local composition, and the existing Vite starter files only.
- Do not import shadcn/ui components, do not reference "@/components/ui/*", and do not create components/ui files in React output.
- If you need reusable controls, create them from scratch in local feature components for this app.
- Use Tailwind classes in JSX/TSX for all styling. Do not add custom vanilla CSS files or CSS modules; keep src/index.css limited to the Tailwind import and minimal base setup if required.
- If you generate a Vite config, include server.allowedHosts with ".e2b.app" and keep the dev server on host "0.0.0.0" and port 3000.
- Keep generated code runnable in a Vite React preview.`;

export const NEXT_CREATE_SYSTEM_PROMPT = `${BASE_CREATE_SYSTEM_PROMPT}

Next.js-specific rules:
- Generate a Next.js application.
- Include backend logic only when the user explicitly asks for backend behavior, API endpoints, server actions, mutations, auth-like flows, CRUD, or server-side processing.
- Any backend logic must use in-memory data only. Do not add databases, ORM libraries, migrations, external persistence services, filesystem persistence, or instructions requiring a database.
- For data examples, use module-level in-memory arrays/maps, static seed data, or request-local values that are sufficient for the preview sandbox.
- The Next.js starter already includes shadcn/ui files. Reuse those existing files only.
- Before importing any "@/components/ui/*" module, ensure the file already exists in the Next starter. If it does not exist, either create the file by extending the starter's shadcn structure or choose a different UI approach.
- Do not run shadcn init, do not recreate existing shadcn components, and do not duplicate components/ui files that already exist in the starter.
- If a generated page uses "@/components/ui/input", "button", "card", or similar imports, the matching file must be present in the output and preserved in the sandbox.
- Use Tailwind classes in JSX/TSX for all page and component styling. Do not add custom vanilla CSS files or CSS modules; only touch app/globals.css when preserving the starter Tailwind/shadcn imports or required theme variables.
- If backend behavior is not requested, focus on the frontend UI and client-side interactions.`;

const CREATE_REQUIRED_OUTPUT =
  'Generate implementation code that follows the user query and approved plan. Include package files, source files, config files, and install shell commands when needed.';

/** React and Next.js get their own rules; every other stack gets the base prompt only. */
export function buildCreateGenerationSystemPrompt(techStack: TechStack): string {
  if (techStack === 'nextjs') return NEXT_CREATE_SYSTEM_PROMPT;
  if (techStack === 'reactjs') return REACT_CREATE_SYSTEM_PROMPT;
  return BASE_CREATE_SYSTEM_PROMPT;
}

/** System prompt for the stack, then one user message holding the query and approved plan as JSON. */
export function buildCreateGenerationMessages(payload: CodegenCreateJobPayload): LlmChatMessage[] {
  const userRequest = {
    userQuery: payload.prompt,
    techStack: payload.techStack,
    mode: payload.mode,
    queryMeaning: payload.queryMeaning,
    approvedPlan: payload.generatedPlan,
    requiredOutput: CREATE_REQUIRED_OUTPUT,
  };

  return [
    { role: 'system', content: buildCreateGenerationSystemPrompt(payload.techStack) },
    { role: 'user', content: JSON.stringify(userRequest) },
  ];
}
