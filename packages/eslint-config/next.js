import pluginNext from '@next/eslint-plugin-next';
import eslintConfigPrettier from 'eslint-config-prettier/flat';

import { config as reactConfig } from './react-internal.js';

export const nextRules = {
  files: ['**/*.{js,jsx,ts,tsx}'],
  plugins: { '@next/next': pluginNext },
  rules: {
    ...pluginNext.configs.recommended.rules,
    ...pluginNext.configs['core-web-vitals'].rules,
  },
};

export const nextJsConfig = [...reactConfig, nextRules, eslintConfigPrettier];
