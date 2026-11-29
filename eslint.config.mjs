import { config } from '@repo/eslint-config/base';
import { nextRules } from '@repo/eslint-config/next-js';
import { reactRules } from '@repo/eslint-config/react-internal';

export default [
  ...config,
  reactRules,
  {
    ...nextRules,
    files: [
      'apps/web/**/*.{js,jsx,ts,tsx}',
      'sandbox-templates/starters/next/**/*.{js,jsx,ts,tsx}',
    ],
    settings: { next: { rootDir: ['apps/web/', 'sandbox-templates/starters/next/'] } },
  },
];
