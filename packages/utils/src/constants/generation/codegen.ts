/**
 * Code generation-related constants
 */
/**
 * Code generation-related constants
 */
import type { TechStack } from '@repo/utils/constants/generation/app';
import type { CodegenPreviewTemplate } from '@repo/utils/constants/types/codegen';

/**
 * Vite answers `/` with 200 even when no module compiles, so the app is built once: that reports
 * missing packages, missing exports and CSS errors. Leftover Tailwind at-rules in the built CSS mean
 * Tailwind never ran and the page has no styles.
 */
const VITE_CHECK_COMMAND = [
  'out=/tmp/unlovable-preview-check',
  'rm -rf "$out"',
  'NO_COLOR=1 bunx vite build --outDir "$out" --logLevel error 2>&1 || exit $?',
  `if grep -rqE '@(tailwind|theme|apply)[[:space:]{]' --include='*.css' "$out"; then echo 'Tailwind CSS did not run: the built CSS still holds @tailwind, @theme or @apply rules, so the page has no styles. Check that the Tailwind version, the build plugin and the stylesheet match.'; exit 1; fi`,
].join('; ');

export const CODEGEN_PREVIEW_TEMPLATES = {
  reactjs: {
    kind: 'vite',
    techStack: 'reactjs',
    starterName: 'vite',
    devAlias: 'unlovable-vite-dev',
    prodAlias: 'unlovable-vite',
    appDir: '/home/user/app',
    port: 3000,
    installCommand: 'bun install',
    buildCommand: 'bun run build',
    startCommand: 'bun run dev --host 0.0.0.0 --port 3000',
    checkCommand: VITE_CHECK_COMMAND,
  },
  nextjs: {
    kind: 'next',
    techStack: 'nextjs',
    starterName: 'next',
    devAlias: 'unlovable-next-dev',
    prodAlias: 'unlovable-next',
    appDir: '/home/user/app',
    port: 3000,
    installCommand: 'bun install',
    buildCommand: 'bun run build',
    startCommand: 'bun run dev --hostname 0.0.0.0 --port 3000',
    // Next.js renders on the server, so the probe itself gets a 500 when the page is broken.
    checkCommand: null,
  },
} as const satisfies Record<Extract<TechStack, 'reactjs' | 'nextjs'>, CodegenPreviewTemplate>;

export function getCodegenPreviewTemplate(techStack: TechStack) {
  if (techStack === 'reactjs' || techStack === 'nextjs') {
    return CODEGEN_PREVIEW_TEMPLATES[techStack];
  }

  return null;
}

export function getCodegenPreviewTemplateAlias(
  template: CodegenPreviewTemplate,
  environment: string | undefined
) {
  return environment === 'production' ? template.prodAlias : template.devAlias;
}
