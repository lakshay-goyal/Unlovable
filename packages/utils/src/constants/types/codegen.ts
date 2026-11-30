import type { TechStack } from '@repo/utils/constants/generation/app';

type CodegenPreviewTemplateKind = 'vite' | 'next';

export type CodegenPreviewTemplate = {
  kind: CodegenPreviewTemplateKind;
  techStack: Extract<TechStack, 'reactjs' | 'nextjs'>;
  starterName: 'vite' | 'next';
  devAlias: string;
  prodAlias: string;
  appDir: string;
  port: number;
  installCommand: string;
  buildCommand: string;
  startCommand: string;
};
