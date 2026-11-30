/**
 * OpenRouter prompt construction for code generation.
 *
 * The model is asked to return a single Bolt-format XML document. The system
 * prompt is stack-specific: React/Vite starts from a clean starter (no shadcn),
 * Next.js starts from a starter that already ships shadcn/ui. `createMessages`
 * pairs the system prompt with the approved plan + user query for the request.
 */

/**
 * OpenRouter prompt construction for code generation.
 *
 * The model is asked to return a single Bolt-format XML document. The system
 * prompt is stack-specific: React/Vite starts from a clean starter (no shadcn),
 * Next.js starts from a starter that already ships shadcn/ui. `createMessages`
 * pairs the system prompt with the approved plan + user query for the request.
 */
/**
 * OpenRouter prompt construction for code generation.
 *
 * The model is asked to return a single Bolt-format XML document. The system
 * prompt is stack-specific: React/Vite starts from a clean starter (no shadcn),
 * Next.js starts from a starter that already ships shadcn/ui. `createMessages`
 * pairs the system prompt with the approved plan + user query for the request.
 */
/**
 * OpenRouter prompt construction for code generation.
 *
 * The model is asked to return a single Bolt-format XML document. The system
 * prompt is stack-specific: React/Vite starts from a clean starter (no shadcn),
 * Next.js starts from a starter that already ships shadcn/ui. `createMessages`
 * pairs the system prompt with the approved plan + user query for the request.
 */
import type { CodeGenerationWorkerJob } from '@repo/service-integrations/plans';

const baseCodeGenerationSystemPrompt =
  'You are a code generation service for a frontend playground. Return only one XML document in the Bolt format. Use <boltArtifact id="..." title="..."> with multiple <boltAction> children. Each action content must be wrapped in <![CDATA[...]]>. Supported actions are type="chatbot-header", type="shell", type="file" with filePath, and type="chatbot-footer". You must include at least one type="file" action with a valid filePath, and for complete projects include package/config/source files. The starter shape depends on the selected stack: React/Vite starts from a clean starter with no shadcn/ui preinstalled, while Next.js starts from a starter that already includes shadcn/ui files. Only use UI files that exist in the selected starter. Strictly use Tailwind CSS utility classes for layout, spacing, typography, colors, responsive behavior, states, and animations instead of vanilla CSS rules. Do not include markdown fences or prose outside XML.';

const reactCodeGenerationSystemPrompt = `${baseCodeGenerationSystemPrompt}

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

const nextCodeGenerationSystemPrompt = `${baseCodeGenerationSystemPrompt}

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

export function getCodeGenerationSystemPrompt(techStack: CodeGenerationWorkerJob['techStack']) {
  if (techStack === 'nextjs') {
    return nextCodeGenerationSystemPrompt;
  }

  if (techStack === 'reactjs') {
    return reactCodeGenerationSystemPrompt;
  }

  return baseCodeGenerationSystemPrompt;
}

export function createMessages(job: CodeGenerationWorkerJob) {
  return [
    {
      role: 'system',
      content: getCodeGenerationSystemPrompt(job.techStack),
    },
    {
      role: 'user',
      content: JSON.stringify({
        userQuery: job.prompt,
        techStack: job.techStack,
        mode: job.mode,
        queryMeaning: job.queryMeaning,
        approvedPlan: job.generatedPlan,
        requiredOutput:
          'Generate implementation code that follows the user query and approved plan. Include package files, source files, config files, and install shell commands when needed.',
      }),
    },
  ];
}
