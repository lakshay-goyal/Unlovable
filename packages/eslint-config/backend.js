import js from '@eslint/js';
import eslintConfigPrettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import { config as baseConfig } from './base.js';

/**
 * ============================================================================
 * BACKEND ESLINT CONFIGURATION FOR @repo/eslint-config
 * ============================================================================
 *
 * A strict configuration specifically designed for backend/Node.js applications.
 * Extends the base config with Node.js and server-specific rules.
 *
 * Features:
 * - Node.js globals
 * - Strict type safety for API contracts
 * - Error handling enforcement
 * - No DOM/browser APIs
 * - Strict async/await handling
 *
 * @type {import("eslint").Linter.Config[]}
 * ============================================================================
 */

export const backendConfig = [
  ...baseConfig,

  // ==========================================================================
  // 1. BACKEND LANGUAGE OPTIONS
  // ==========================================================================
  {
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        // Node.js globals
        ...globals.node,
        // Bun-specific globals
        Bun: 'readonly',
        // Common test globals
        describe: 'readonly',
        it: 'readonly',
        test: 'readonly',
        expect: 'readonly',
        beforeAll: 'readonly',
        afterAll: 'readonly',
        beforeEach: 'readonly',
        afterEach: 'readonly',
        jest: 'readonly',
      },
    },
  },

  // ==========================================================================
  // 2. BACKEND SPECIFIC RULES
  // ==========================================================================
  {
    rules: {
      // ---------------------------------------------------------------------
      // NO BROWSER APIs IN BACKEND
      // ---------------------------------------------------------------------

      /**
       * Disallow use of window global.
       */
      'no-restricted-globals': ['error', {
        name: 'window',
        message: 'Do not use window in backend code. Use global or globalThis instead.',
      }, {
        name: 'document',
        message: 'Do not use document in backend code.',
      }, {
        name: 'navigator',
        message: 'Do not use navigator in backend code.',
      }, {
        name: 'alert',
        message: 'Do not use alert in backend code.',
      }, {
        name: 'confirm',
        message: 'Do not use confirm in backend code.',
      }, {
        name: 'prompt',
        message: 'Do not use prompt in backend code.',
      }, {
        name: 'localStorage',
        message: 'Do not use localStorage in backend code.',
      }, {
        name: 'sessionStorage',
        message: 'Do not use sessionStorage in backend code.',
      }, {
        name: 'fetch',
        message: 'Consider using a typed HTTP client instead of raw fetch.',
      }],

      // ---------------------------------------------------------------------
      // STRICT ERROR HANDLING
      // ---------------------------------------------------------------------

      /**
       * Disallow throwing literals (must throw Error objects).
       */
      'no-throw-literal': 'error',

      /**
       * Enforce consistent returning of error codes in callbacks.
       */
      'handle-callback-err': ['error', '^(err|error)$'],

      /**
       * Disallow unmodified conditions of loops.
       */
      'no-unmodified-loop-condition': 'error',

      /**
       * Disallow unnecessary .call() and .apply().
       */
      'no-useless-call': 'error',

      // ---------------------------------------------------------------------
      // NODE.JS SPECIFIC (TypeScript)
      // ---------------------------------------------------------------------

      /**
       * Enforce using Buffer.from() instead of new Buffer().
       */
      '@typescript-eslint/prefer-reduce-type-parameter': 'error',

      /**
       * Enforce consistent handling of async errors.
       */
      '@typescript-eslint/no-floating-promises': ['error', {
        ignoreVoid: false, // Stricter than base - require explicit handling
        ignoreIIFE: false,
      }],

      /**
       * Require explicit return types for all exported functions.
       * Stricter than base - no exceptions for typed function expressions.
       */
      '@typescript-eslint/explicit-function-return-type': ['error', {
        allowExpressions: false,
        allowTypedFunctionExpressions: false,
        allowHigherOrderFunctions: false,
        allowDirectConstAssertionInArrowFunctions: false,
        allowConciseArrowFunctionExpressionsStartingWithVoid: false,
      }],

      /**
       * Require explicit return types on module boundaries.
       */
      '@typescript-eslint/explicit-module-boundary-types': ['error', {
        allowTypedFunctionExpressions: false,
        allowHigherOrderFunctions: false,
      }],

      /**
       * Disallow async functions which have no await expression.
       */
      '@typescript-eslint/require-await': 'error',

      /**
       * Enforce consistent usage of type imports.
       */
      '@typescript-eslint/consistent-type-imports': ['error', {
        prefer: 'type-imports',
        fixStyle: 'separate-type-imports',
        disallowTypeAnnotations: true,
      }],

      /**
       * Enforce that a return statement should be present in callbacks of array methods.
       */
      'array-callback-return': ['error', {
        allowImplicit: false,
        checkForEach: false,
      }],

      /**
       * Enforce a maximum number of lines per function.
       */
      'max-lines-per-function': ['warn', {
        max: 100,
        skipBlankLines: true,
        skipComments: true,
      }],

      /**
       * Enforce a maximum number of parameters in function definitions.
       */
      'max-params': ['error', { max: 4 }],

      /**
       * Enforce newlines between operands of ternary expressions.
       */
      'multiline-ternary': ['error', 'always-multiline'],

      /**
       * Disallow use of the void operator.
       */
      'no-void': ['error', { allowAsStatement: true }],

      /**
       * Enforce consistent brace style for all control statements.
       */
      'brace-style': ['error', '1tbs', { allowSingleLine: false }],

      /**
       * Enforce camelcase naming convention.
       */
      'camelcase': ['error', {
        properties: 'always',
        ignoreDestructuring: false,
        ignoreImports: false,
        ignoreGlobals: true,
      }],

      /**
       * Enforce default clauses in switch statements to be last.
       */
      'default-case-last': 'error',

      /**
       * Enforce default parameters to be last.
       */
      'default-param-last': 'error',

      /**
       * Enforce dot notation whenever possible.
       */
      'dot-notation': ['error', {
        allowKeywords: true,
        allowPattern: '',
      }],

      /**
       * Require the use of === and !==.
       */
      'eqeqeq': ['error', 'always', { null: 'ignore' }],

      /**
       * Require function names to match the name of the variable or property.
       */
      'func-name-matching': ['error', 'always'],

      /**
       * Enforce a consistent naming convention for functions.
       */
      'func-names': ['error', 'as-needed'],

      /**
       * Require grouping of getter and setter pairs in object literals and classes.
       */
      'grouped-accessor-pairs': ['error', 'getBeforeSet'],

      /**
       * Disallow specified identifiers.
       */
      'id-denylist': ['error', 'e', 'cb', 'callback', 'data', 'err'],

      /**
       * Enforce a maximum depth that blocks can be nested.
       */
      'max-depth': ['warn', { max: 4 }],

      /**
       * Enforce a maximum length for lines of code.
       */
      'max-len': ['warn', {
        code: 120,
        tabWidth: 2,
        ignoreUrls: true,
        ignoreStrings: true,
        ignoreTemplateLiterals: true,
        ignoreRegExpLiterals: true,
      }],

      /**
       * Require constructor names to begin with a capital letter.
       */
      'new-cap': ['error', {
        newIsCap: true,
        capIsNew: false,
        properties: true,
      }],

      /**
       * Disallow use of bitwise operators.
       */
      'no-bitwise': 'error',

      /**
       * Disallow use of chained assignment expressions.
       */
      'no-multi-assign': 'error',

      /**
       * Disallow negated conditions.
       */
      'no-negated-condition': 'warn',

      /**
       * Disallow nested ternary expressions.
       */
      'no-nested-ternary': 'error',

      /**
       * Disallow use of the Object constructor.
       */
      'no-object-constructor': 'error',

      /**
       * Disallow use of unary operators, ++ and --.
       */
      'no-plusplus': ['error', { allowForLoopAfterthoughts: true }],

      /**
       * Disallow specified syntax.
       */
      'no-restricted-syntax': ['error', {
        selector: 'LabeledStatement',
        message: 'Labels are a form of GOTO; using them makes code confusing and hard to maintain and understand.',
      }, {
        selector: 'WithStatement',
        message: '`with` is disallowed in strict mode because it makes code impossible to predict and optimize.',
      }],

      /**
       * Disallow ternary operators when simpler alternatives exist.
       */
      'no-unneeded-ternary': ['error', { defaultAssignment: false }],

      /**
       * Disallow whitespace before properties.
       */
      'no-whitespace-before-property': 'error',

      /**
       * Enforce consistent spacing inside braces.
       */
      'object-curly-spacing': ['error', 'always'],

      /**
       * Enforce placing object properties on separate lines.
       */
      'object-property-newline': ['error', {
        allowAllPropertiesOnSameLine: true,
      }],

      /**
       * Enforce variables to be declared either together or separately.
       */
      'one-var': ['error', 'never'],

      /**
       * Require assignment operator shorthand where possible.
       */
      'operator-assignment': ['error', 'always'],

      /**
       * Enforce consistent linebreak style for operators.
       */
      'operator-linebreak': ['error', 'after', {
        overrides: {
          '?': 'before',
          ':': 'before',
        },
      }],

      /**
       * Require or disallow padding lines between statements.
       */
      'padding-line-between-statements': ['error',
        { blankLine: 'always', prev: '*', next: 'return' },
        { blankLine: 'always', prev: ['const', 'let', 'var'], next: '*' },
        { blankLine: 'any', prev: ['const', 'let', 'var'], next: ['const', 'let', 'var'] },
        { blankLine: 'always', prev: 'directive', next: '*' },
        { blankLine: 'any', prev: 'directive', next: 'directive' },
      ],

      /**
       * Disallow using Object.assign with an object literal as the first argument.
       */
      'prefer-object-spread': 'error',

      /**
       * Require rest parameters instead of arguments.
       */
      'prefer-rest-params': 'error',

      /**
       * Require spread operators instead of .apply().
       */
      'prefer-spread': 'error',

      /**
       * Require template literals instead of string concatenation.
       */
      'prefer-template': 'error',

      /**
       * Enforce spacing between rest and spread operators and their expressions.
       */
      'rest-spread-spacing': ['error', 'never'],

      /**
       * Enforce consistent spacing before or after semicolons.
       */
      'semi-spacing': ['error', { before: false, after: true }],

      /**
       * Enforce location of semicolons.
       */
      'semi-style': ['error', 'last'],

      /**
       * Require object keys to be sorted.
       */
      'sort-keys': ['off', 'asc', { caseSensitive: true, natural: false, minKeys: 2 }],

      /**
       * Require variables within the same declaration block to be sorted.
       */
      'sort-vars': 'off',

      /**
       * Enforce consistent spacing before blocks.
       */
      'space-before-blocks': ['error', 'always'],

      /**
       * Enforce consistent spacing before function definition opening parenthesis.
       */
      'space-before-function-paren': ['error', {
        anonymous: 'never',
        named: 'never',
        asyncArrow: 'always',
      }],

      /**
       * Enforce consistent spacing inside parentheses.
       */
      'space-in-parens': ['error', 'never'],

      /**
       * Require spacing around infix operators.
       */
      'space-infix-ops': 'error',

      /**
       * Enforce spacing around colons of switch statements.
       */
      'switch-colon-spacing': ['error', { after: true, before: false }],

      /**
       * Require or disallow spacing between template tags and their literals.
       */
      'template-tag-spacing': ['error', 'never'],

      /**
       * Require immediate function invocation to be wrapped in parentheses.
       */
      'wrap-iife': ['error', 'inside', { functionPrototypeMethods: true }],

      /**
       * Require regex literals to be wrapped in parentheses.
       */
      'wrap-regex': 'off',

      /**
       * Require or disallow spacing around the * in yield* expressions.
       */
      'yield-star-spacing': ['error', { before: false, after: true }],
    },
  },

  // ==========================================================================
  // 3. CONFIG FILE OVERRIDES (more relaxed for config files)
  // ==========================================================================
  {
    files: [
      '**/*.config.{js,ts,mjs,cjs}',
      '**/scripts/**/*.{js,ts}',
    ],
    rules: {
      'no-console': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/explicit-module-boundary-types': 'off',
    },
  },

  // ==========================================================================
  // 4. TEST FILE OVERRIDES
  // ==========================================================================
  {
    files: [
      '**/*.test.{ts,tsx}',
      '**/*.spec.{ts,tsx}',
      '**/test/**/*.{ts,tsx}',
      '**/tests/**/*.{ts,tsx}',
      '**/__tests__/**/*.{ts,tsx}',
      '**/__mocks__/**/*.{ts,tsx}',
    ],
    rules: {
      'max-lines-per-function': 'off',
      'no-console': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/unbound-method': 'off',
    },
  },
];
