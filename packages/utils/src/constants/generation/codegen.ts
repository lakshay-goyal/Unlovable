/**
 * Code generation-related constants
 */
/**
 * Code generation-related constants
 */
import type { TechStack } from '@repo/utils/constants/generation/app';
import type { CodegenPreviewTemplate } from '@repo/utils/constants/types/codegen';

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
  environment = process.env.NODE_ENV
) {
  return environment === 'production' ? template.prodAlias : template.devAlias;
}
