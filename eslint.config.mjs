import { config } from './packages/eslint-config/base.js';
import { nextRules } from './packages/eslint-config/next.js';
import { reactRules } from './packages/eslint-config/react-internal.js';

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
