import { Template } from 'e2b';

import { CODEGEN_PREVIEW_TEMPLATES } from '@repo/utils/constants/generation/codegen';

function createBaseTemplate(starterPath: string, installCommand: string) {
  return Template({ fileContextPath: '.' })
    .fromBunImage('1.3')
    .setWorkdir('/home/user/app')
    .copy(starterPath, '/home/user/app')
    .runCmd(installCommand)
    .runCmd('bun pm cache rm || true');
}

const viteTemplate = createBaseTemplate('starters/vite', 'bun install');
const nextTemplate = createBaseTemplate('starters/next', 'bun install');

export const templates = [
  {
    name: 'vite',
    devAlias: CODEGEN_PREVIEW_TEMPLATES.reactjs.devAlias,
    prodAlias: CODEGEN_PREVIEW_TEMPLATES.reactjs.prodAlias,
    template: viteTemplate,
  },
  {
    name: 'next',
    devAlias: CODEGEN_PREVIEW_TEMPLATES.nextjs.devAlias,
    prodAlias: CODEGEN_PREVIEW_TEMPLATES.nextjs.prodAlias,
    template: nextTemplate,
  },
] as const;
