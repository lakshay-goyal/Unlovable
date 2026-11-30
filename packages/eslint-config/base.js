import { fileURLToPath } from 'node:url';

import js from '@eslint/js';
import eslintConfigPrettier from 'eslint-config-prettier/flat';
import importPlugin from 'eslint-plugin-import';
import turboPlugin from 'eslint-plugin-turbo';
import unusedImports from 'eslint-plugin-unused-imports';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const tsFiles = ['**/*.{ts,tsx,mts,cts}'];

/** Shared by every workspace and the root CLI. Formatting belongs to Prettier. */
export const config = tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/{dist,build,out,coverage,web-build}/**',
      '**/{.next,.turbo,.expo,.expo-shared,.cache,.vercel,.terraform}/**',
      '**/{ios,android,board}/**',
      '**/*.tsbuildinfo',
      '**/next-env.d.ts',
      '**/expo-env.d.ts',
      '**/drizzle/meta/**',
      '**/.claude/worktrees/**',
      '**/.data/**',
    ],
  },
  js.configs.recommended,
  {
    languageOptions: { globals: globals.node },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    plugins: { import: importPlugin, turbo: turboPlugin, 'unused-imports': unusedImports },
    rules: {
      curly: ['error', 'all'],
      'max-classes-per-file': ['error', 1],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-extend-native': 'error',
      'no-new-func': 'error',
      'no-unused-private-class-members': 'error',
      'no-param-reassign': ['error', { props: false }],
      'no-return-assign': ['error', 'always'],
      'no-self-compare': 'error',
      'no-throw-literal': 'error',
      'no-unused-vars': 'off',
      'object-shorthand': 'error',
      'prefer-const': 'error',
      'prefer-template': 'error',
      'import/first': 'error',
      'import/no-duplicates': 'error',
      'import/no-useless-path-segments': 'error',
      'import/order': [
        'error',
        {
          groups: ['builtin', 'external', 'internal', 'parent', 'sibling', 'index', 'type'],
          pathGroups: [{ pattern: '@repo/**', group: 'internal', position: 'before' }],
          pathGroupsExcludedImportTypes: ['builtin', 'type'],
          'newlines-between': 'always',
          alphabetize: { order: 'asc', caseInsensitive: true },
        },
      ],
      'unused-imports/no-unused-imports': 'error',
      'unused-imports/no-unused-vars': [
        'error',
        {
          vars: 'all',
          args: 'all',
          caughtErrors: 'all',
          varsIgnorePattern: '^_',
          argsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],
      'turbo/no-undeclared-env-vars': 'error',
    },
  },
  {
    files: ['**/*.{js,cjs}'],
    languageOptions: { sourceType: 'commonjs' },
  },
  {
    basePath: repoRoot,
    files: ['**/eslint.config.js', '**/packages/eslint-config/*.js', '**/postcss.config.js'],
    languageOptions: { sourceType: 'module' },
  },
  {
    files: tsFiles,
    extends: [...tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: repoRoot } },
    rules: {
      '@typescript-eslint/no-unused-vars': 'off',
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'separate-type-imports' },
      ],
      '@typescript-eslint/consistent-type-exports': 'error',
      '@typescript-eslint/no-import-type-side-effects': 'error',
      '@typescript-eslint/no-floating-promises': ['error', { ignoreVoid: true }],
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/ban-ts-comment': [
        'error',
        {
          'ts-expect-error': 'allow-with-description',
          'ts-ignore': true,
          'ts-nocheck': true,
          minimumDescriptionLength: 10,
        },
      ],
    },
  },
  // Standalone build/config scripts have no TS project; keep syntax checks active.
  {
    basePath: repoRoot,
    files: [
      '**/*.config.{ts,mts,cts}',
      '**/sandbox-templates/*.ts',
      '**/sandbox-templates/starters/**/*.{ts,tsx}',
      '**/packages/component-library-indexer/scripts/*.ts',
    ],
    extends: [tseslint.configs.disableTypeChecked],
  },
  // These tests intentionally share the web app's separate TypeScript project.
  {
    basePath: repoRoot,
    files: ['**/packages/tests/src/{web,support}/**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: {
        projectService: false,
        project: ['packages/tests/tsconfig.web.json'],
        tsconfigRootDir: repoRoot,
      },
    },
  },
  {
    basePath: repoRoot,
    files: ['**/packages/tests/**/*.{ts,tsx}', '**/testing/**/*.ts', '**/in-memory-*.ts'],
    rules: {
      'max-classes-per-file': 'off',
      // Test doubles and in-memory adapters implement asynchronous interfaces.
      '@typescript-eslint/require-await': 'off',
    },
  },
  {
    files: ['**/*.test.{ts,tsx}'],
    rules: {
      // Bun's resolves/rejects matchers are typed as void but must still be awaited.
      '@typescript-eslint/await-thenable': 'off',
      // expect.any/objectContaining return any, including nested expected values.
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
    },
  },
  {
    basePath: repoRoot,
    files: ['**/apps/mobile/**/*.{ts,tsx}'],
    rules: {
      // Metro resolves these static requires to bundled numeric asset IDs.
      '@typescript-eslint/no-require-imports': [
        'error',
        { allow: ['\\.(png|jpe?g|webp|gif|svg)$'] },
      ],
    },
  },
  eslintConfigPrettier
);
