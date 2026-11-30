import eslintConfigPrettier from 'eslint-config-prettier/flat';
import pluginReact from 'eslint-plugin-react';
import pluginReactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

import { config as baseConfig } from './base.js';

export const reactRules = {
  files: ['**/*.{jsx,tsx}', '**/hooks/**/*.ts'],
  plugins: { react: pluginReact, 'react-hooks': pluginReactHooks },
  languageOptions: {
    parserOptions: { ecmaFeatures: { jsx: true } },
    globals: globals.browser,
  },
  settings: { react: { version: 'detect' } },
  rules: {
    ...pluginReact.configs.recommended.rules,
    ...pluginReact.configs['jsx-runtime'].rules,
    ...pluginReactHooks.configs.recommended.rules,
    'react/prop-types': 'off',
    'react-hooks/exhaustive-deps': 'error',
    'react/jsx-no-useless-fragment': 'error',
    'react/jsx-key': ['error', { checkFragmentShorthand: true }],
    'react/jsx-no-target-blank': 'error',
  },
};

export const config = [...baseConfig, reactRules, eslintConfigPrettier];
