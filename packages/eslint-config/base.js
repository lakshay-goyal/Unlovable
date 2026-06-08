import js from '@eslint/js';
import eslintConfigPrettier from 'eslint-config-prettier';
import turboPlugin from 'eslint-plugin-turbo';
import tseslint from 'typescript-eslint';
import unusedImports from 'eslint-plugin-unused-imports';
import importPlugin from 'eslint-plugin-import';

/**
 * ============================================================================
 * SHARED BASE ESLINT CONFIGURATION FOR @repo/eslint-config
 * ============================================================================
 *
 * This is the shared base configuration used by all packages and apps.
 * It enforces:
 * - Strict type safety with no implicit any
 * - Consistent function declaration patterns
 * - Removal of all unused variables, functions, and imports
 * - Proper code structure
 *
 * @type {import("eslint").Linter.Config[]}
 * ============================================================================
 */

export const config = [
  // ==========================================================================
  // 1. IGNORE PATTERNS
  // ==========================================================================
  {
    ignores: [
      'dist/**',
      '**/dist/**',
      'node_modules/**',
      '**/node_modules/**',
      '.turbo/**',
      '**/.turbo/**',
      'build/**',
      '**/build/**',
      'out/**',
      '**/out/**',
      '.next/**',
      '**/.next/**',
      '.expo/**',
      '**/.expo/**',
      'ios/**',
      '**/ios/**',
      'android/**',
      '**/android/**',
      'board/**',
      '**/board/**',
      '.eslintcache',
      '**/.cache/**',
      'coverage/**',
      '**/coverage/**',
      '*.tsbuildinfo',
      '**/*.tsbuildinfo',
      '.idea/**',
      '**/.idea/**',
      '.vercel/**',
      '**/.vercel/**',
      'logs/**',
      '**/logs/**',
      'example/**',
      '**/example/**',
    ],
  },

  // ==========================================================================
  // 2. BASE RECOMMENDED CONFIGURATIONS
  // ==========================================================================
  js.configs.recommended,
  eslintConfigPrettier,
  ...tseslint.configs.recommended,

  // ==========================================================================
  // 3. CORE RULES WITH PLUGINS
  // ==========================================================================
  {
    plugins: {
      turbo: turboPlugin,
      'unused-imports': unusedImports,
      import: importPlugin,
    },
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        console: 'readonly',
        process: 'readonly',
        Buffer: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        setImmediate: 'readonly',
        clearImmediate: 'readonly',
      },
    },
    rules: {
      // ---------------------------------------------------------------------
      // TURBOREPO RULES
      // ---------------------------------------------------------------------
      'turbo/no-undeclared-env-vars': 'error',

      // ---------------------------------------------------------------------
      // FUNCTION STRUCTURE RULES
      // ---------------------------------------------------------------------
      'func-style': ['error', 'declaration', { allowArrowFunctions: true }],
      'arrow-body-style': ['error', 'as-needed', { requireReturnForObjectLiteral: true }],
      'func-names': ['error', 'as-needed'],
      'space-before-function-paren': ['error', {
        anonymous: 'never',
        named: 'never',
        asyncArrow: 'always',
      }],

      // ---------------------------------------------------------------------
      // CODE QUALITY RULES
      // ---------------------------------------------------------------------
      'no-console': ['error', { allow: ['warn', 'error', 'info'] }],
      'eqeqeq': ['error', 'always', { null: 'ignore' }],
      'curly': ['error', 'all'],
      'no-alert': 'error',
      'no-debugger': 'error',
      'no-eval': 'error',
      'no-extend-native': 'error',
      'no-extra-bind': 'error',
      'no-extra-label': 'error',
      'no-floating-decimal': 'error',
      'no-implicit-coercion': ['error', { allow: ['!!', '+'] }],
      'no-iterator': 'error',
      'no-lone-blocks': 'error',
      'no-multi-spaces': ['error', { ignoreEOLComments: true }],
      'no-multi-str': 'error',
      'no-new': 'error',
      'no-new-func': 'error',
      'no-new-wrappers': 'error',
      'no-octal-escape': 'error',
      'no-param-reassign': ['error', {
        props: true,
        ignorePropertyModificationsFor: ['acc', 'ctx', 'req', 'res', 'draft'],
      }],
      'no-proto': 'error',
      'no-return-assign': ['error', 'always'],
      'no-self-compare': 'error',
      'no-sequences': 'error',
      'no-return-await': 'error',
      'no-useless-call': 'error',
      'no-useless-concat': 'error',
      'no-useless-escape': 'error',
      'prefer-named-capture-group': 'warn',
      'prefer-promise-reject-errors': ['error', { allowEmptyReject: false }],
      'prefer-regex-literals': ['error', { disallowRedundantWrapping: true }],
      'require-yield': 'error',
      'generator-star-spacing': ['error', { before: false, after: true }],
      'yield-star-spacing': ['error', { before: false, after: true }],

      // ---------------------------------------------------------------------
      // UNUSED IMPORTS PLUGIN
      // ---------------------------------------------------------------------
      'unused-imports/no-unused-imports': 'error',
      'unused-imports/no-unused-vars': [
        'error',
        {
          vars: 'all',
          varsIgnorePattern: '^_',
          args: 'after-used',
          argsIgnorePattern: '^_',
        },
      ],

      // ---------------------------------------------------------------------
      // IMPORT PLUGIN
      // ---------------------------------------------------------------------
      'import/first': 'error',
      'import/no-duplicates': 'error',
      'import/no-useless-path-segments': 'error',
      'import/order': ['error', {
        groups: [
          'builtin',
          'external',
          'internal',
          'parent',
          'sibling',
          'index',
          'type',
        ],
        pathGroups: [
          {
            pattern: '@repo/**',
            group: 'internal',
            position: 'before',
          },
        ],
        'newlines-between': 'always',
        alphabetize: {
          order: 'asc',
          caseInsensitive: true,
        },
      }],
    },
  },

  // ==========================================================================
  // 4. TYPESCRIPT STRICT RULES
  // ==========================================================================
  {
    files: ['**/*.ts', '**/*.tsx'],
    extends: [
      ...tseslint.configs.strictTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // ---------------------------------------------------------------------
      // UNUSED CODE
      // ---------------------------------------------------------------------
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          vars: 'all',
          args: 'all',
          ignoreRestSiblings: false,
          varsIgnorePattern: '^_',
          argsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      '@typescript-eslint/no-unused-private-class-members': 'error',
      '@typescript-eslint/no-unused-expressions': ['error', {
        allowShortCircuit: true,
        allowTernary: true,
      }],

      // ---------------------------------------------------------------------
      // TYPE SAFETY - STRICT
      // ---------------------------------------------------------------------
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unsafe-assignment': 'error',
      '@typescript-eslint/no-unsafe-member-access': 'error',
      '@typescript-eslint/no-unsafe-call': 'error',
      '@typescript-eslint/no-unsafe-return': 'error',
      '@typescript-eslint/no-unsafe-argument': 'error',
      '@typescript-eslint/no-unsafe-declaration-merging': 'error',
      '@typescript-eslint/no-unsafe-function-type': 'error',
      '@typescript-eslint/no-unsafe-enum-comparison': 'error',
      '@typescript-eslint/no-floating-promises': ['error', {
        ignoreVoid: true,
        ignoreIIFE: true,
      }],
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/no-misused-promises': ['error', {
        checksConditionals: true,
        checksVoidReturn: true,
        checksSpreads: true,
      }],
      '@typescript-eslint/no-confusing-void-expression': 'error',
      '@typescript-eslint/require-await': 'error',
      '@typescript-eslint/promise-function-async': ['error', {
        checkArrowFunctions: true,
        checkFunctionDeclarations: true,
        checkMethodDeclarations: true,
      }],

      // ---------------------------------------------------------------------
      // TYPE IMPORTS & ASSERTIONS
      // ---------------------------------------------------------------------
      '@typescript-eslint/consistent-type-assertions': ['error', {
        assertionStyle: 'as',
        objectLiteralTypeAssertions: 'allow',
      }],
      '@typescript-eslint/consistent-type-imports': ['error', {
        prefer: 'type-imports',
        fixStyle: 'separate-type-imports',
        disallowTypeAnnotations: true,
      }],
      '@typescript-eslint/no-import-type-side-effects': 'error',

      // ---------------------------------------------------------------------
      // FUNCTION RETURN TYPES
      // ---------------------------------------------------------------------
      '@typescript-eslint/explicit-function-return-type': [
        'error',
        {
          allowExpressions: true,
          allowTypedFunctionExpressions: true,
          allowHigherOrderFunctions: true,
          allowDirectConstAssertionInArrowFunctions: true,
          allowConciseArrowFunctionExpressionsStartingWithVoid: false,
        },
      ],
      '@typescript-eslint/explicit-module-boundary-types': ['error', {
        allowTypedFunctionExpressions: true,
        allowHigherOrderFunctions: true,
      }],

      // ---------------------------------------------------------------------
      // NAMING CONVENTIONS
      // ---------------------------------------------------------------------
      '@typescript-eslint/naming-convention': [
        'error',
        {
          selector: 'typeParameter',
          format: ['PascalCase'],
          leadingUnderscore: 'forbid',
          trailingUnderscore: 'forbid',
        },
        {
          selector: 'interface',
          format: ['PascalCase'],
          custom: {
            regex: '^I[A-Z]',
            match: false,
          },
        },
        {
          selector: 'typeAlias',
          format: ['PascalCase'],
        },
        {
          selector: 'enum',
          format: ['PascalCase'],
        },
        {
          selector: 'enumMember',
          format: ['UPPER_CASE'],
        },
        {
          selector: 'function',
          format: ['camelCase', 'PascalCase'],
          leadingUnderscore: 'allow',
        },
        {
          selector: 'variable',
          format: ['camelCase', 'UPPER_CASE'],
          leadingUnderscore: 'allow',
          trailingUnderscore: 'allow',
        },
        {
          selector: 'parameter',
          format: ['camelCase'],
          leadingUnderscore: 'allow',
        },
        {
          selector: 'classMethod',
          format: ['camelCase'],
          leadingUnderscore: 'allow',
        },
        {
          selector: 'classProperty',
          format: ['camelCase'],
          leadingUnderscore: 'allow',
        },
      ],

      // ---------------------------------------------------------------------
      // BEST PRACTICES
      // ---------------------------------------------------------------------
      '@typescript-eslint/prefer-enum-initializers': 'error',
      '@typescript-eslint/prefer-find': 'error',
      '@typescript-eslint/prefer-nullish-coalescing': ['error', { allowPrimitive: true }],
      '@typescript-eslint/prefer-optional-chain': 'error',
      '@typescript-eslint/prefer-promise-reject-errors': 'error',
      '@typescript-eslint/prefer-string-starts-ends-with': 'error',
      '@typescript-eslint/prefer-ts-expect-error': 'error',
      '@typescript-eslint/strict-boolean-expressions': ['error', {
        allowNullableBoolean: true,
        allowNullableString: true,
        allowNullableNumber: true,
        allowAny: false,
      }],
      '@typescript-eslint/switch-exhaustiveness-check': ['error', {
        allowDefaultCaseForExhaustiveSwitch: false,
        requireDefaultForNonUnion: true,
      }],

      // ---------------------------------------------------------------------
      // ARRAY & TYPE CONSISTENCY
      // ---------------------------------------------------------------------
      '@typescript-eslint/array-type': ['error', {
        default: 'array-simple',
        readonly: 'array-simple',
      }],
      '@typescript-eslint/ban-ts-comment': ['error', {
        'ts-expect-error': { descriptionFormat: '^: .+$' },
        'ts-ignore': true,
        'ts-nocheck': true,
        'ts-check': false,
        minimumDescriptionLength: 10,
      }],
      '@typescript-eslint/no-empty-function': ['error', {
        allow: ['arrowFunctions', 'methods'],
      }],
      '@typescript-eslint/no-extra-non-null-assertion': 'error',
      '@typescript-eslint/no-unnecessary-type-arguments': 'error',
      '@typescript-eslint/no-unnecessary-type-constraint': 'error',
      '@typescript-eslint/no-unnecessary-type-parameters': 'error',
      '@typescript-eslint/no-non-null-asserted-optional-chain': 'error',
      '@typescript-eslint/no-non-null-assertion': 'warn',
      '@typescript-eslint/return-await': ['error', 'always'],
      '@typescript-eslint/restrict-template-expressions': ['error', {
        allowAny: false,
        allowBoolean: true,
        allowNullish: true,
        allowNumber: true,
        allowRegExp: true,
        allowNever: false,
      }],
      '@typescript-eslint/restrict-plus-operands': ['error', {
        allowAny: false,
        allowBoolean: false,
        allowNullish: false,
        allowNumberAndString: true,
        allowRegExp: false,
        skipCompoundAssignments: false,
      }],

      // ---------------------------------------------------------------------
      // FORMATTING & STYLE
      // ---------------------------------------------------------------------
      '@typescript-eslint/brace-style': ['error', '1tbs', { allowSingleLine: false }],
      '@typescript-eslint/comma-spacing': ['error', { before: false, after: true }],
      '@typescript-eslint/default-param-last': 'error',
      '@typescript-eslint/dot-notation': ['error', {
        allowKeywords: true,
        allowPattern: '',
      }],
      '@typescript-eslint/func-call-spacing': ['error', 'never'],
      '@typescript-eslint/indent': ['error', 2, {
        SwitchCase: 1,
        VariableDeclarator: 1,
        outerIIFEBody: 1,
        MemberExpression: 1,
        FunctionDeclaration: { parameters: 1, body: 1 },
        FunctionExpression: { parameters: 1, body: 1 },
        CallExpression: { arguments: 1 },
        ArrayExpression: 1,
        ObjectExpression: 1,
        ImportDeclaration: 1,
        flatTernaryExpressions: false,
        ignoreComments: false,
        offsetTernaryExpressions: true,
      }],
      '@typescript-eslint/lines-between-class-members': ['error', 'always', {
        exceptAfterSingleLine: true,
      }],
      '@typescript-eslint/no-extra-parens': ['error', 'functions'],
      '@typescript-eslint/no-extra-semi': 'error',
      '@typescript-eslint/member-delimiter-style': ['error', {
        multiline: { delimiter: 'semi', requireLast: true },
        singleline: { delimiter: 'semi', requireLast: false },
        multilineDetection: 'brackets',
      }],
      '@typescript-eslint/member-ordering': ['error', {
        default: [
          'public-static-field',
          'protected-static-field',
          'private-static-field',
          'public-decorated-field',
          'protected-decorated-field',
          'private-decorated-field',
          'public-instance-field',
          'protected-instance-field',
          'private-instance-field',
          'public-abstract-field',
          'protected-abstract-field',
          'private-abstract-field',
          'public-constructor',
          'protected-constructor',
          'private-constructor',
          'public-static-method',
          'protected-static-method',
          'private-static-method',
          'public-decorated-method',
          'protected-decorated-method',
          'private-decorated-method',
          'public-instance-method',
          'protected-instance-method',
          'private-instance-method',
          'public-abstract-method',
          'protected-abstract-method',
          'private-abstract-method',
        ],
      }],
      '@typescript-eslint/method-signature-style': ['error', 'property'],
      '@typescript-eslint/type-annotation-spacing': ['error', {
        before: false,
        after: true,
        overrides: { arrow: { before: true, after: true } },
      }],
      '@typescript-eslint/unbound-method': ['error', { ignoreStatic: true }],
      '@typescript-eslint/no-confusing-void-expression': ['error', {
        ignoreArrowShorthand: true,
        ignoreVoidOperator: true,
      }],
      '@typescript-eslint/no-duplicate-class-members': 'error',
      '@typescript-eslint/no-duplicate-enum-values': 'error',
      '@typescript-eslint/no-duplicate-type-constituents': 'error',
      '@typescript-eslint/no-dynamic-delete': 'error',
      '@typescript-eslint/no-empty-object-type': 'error',
      '@typescript-eslint/no-misused-in-literal-check': 'error',
      '@typescript-eslint/no-misused-spread': 'error',
      '@typescript-eslint/no-mixed-enums': 'error',
      '@typescript-eslint/no-namespace': 'error',
      '@typescript-eslint/no-require-imports': 'error',
      '@typescript-eslint/no-unnecessary-boolean-literal-compare': 'error',
      '@typescript-eslint/no-unnecessary-condition': 'error',
      '@typescript-eslint/no-unnecessary-qualifier': 'error',
      '@typescript-eslint/no-unnecessary-template-expression': 'error',
    },
  },

  // ==========================================================================
  // 5. CONFIG FILE OVERRIDES
  // ==========================================================================
  {
    files: [
      '**/*.config.{js,ts,mjs}',
      '**/scripts/**/*.{js,ts}',
      '**/drizzle.config.ts',
      '**/metro.config.js',
    ],
    rules: {
      'no-console': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/explicit-function-return-type': 'off',
    },
  },

  // ==========================================================================
  // 6. TEST FILE OVERRIDES
  // ==========================================================================
  {
    files: [
      '**/*.test.{ts,tsx}',
      '**/*.spec.{ts,tsx}',
      '**/test/**/*.{ts,tsx}',
      '**/tests/**/*.{ts,tsx}',
      '**/__tests__/**/*.{ts,tsx}',
    ],
    rules: {
      'max-lines-per-function': 'off',
      'no-console': 'off',
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
];
