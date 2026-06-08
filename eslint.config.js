import js from '@eslint/js';
import eslintConfigPrettier from 'eslint-config-prettier';
import turboPlugin from 'eslint-plugin-turbo';
import tseslint from 'typescript-eslint';
import unusedImports from 'eslint-plugin-unused-imports';
import importPlugin from 'eslint-plugin-import';

/**
 * ============================================================================
 * STRICT ROOT ESLINT CONFIGURATION FOR UNLOVABLE-V2
 * ============================================================================
 *
 * This configuration enforces:
 * - Strict type safety with no implicit any
 * - Consistent function declaration patterns
 * - Removal of all unused variables, functions, and imports
 * - Proper return type annotations
 * - Code structure consistency across the entire codebase
 *
 * WARNING: This is a STRICT configuration. All rules are set to "error"
 * to ensure maximum code quality and consistency.
 * ============================================================================
 */

export default tseslint.config(
  // ==========================================================================
  // 1. GLOBAL IGNORES - Files and folders to exclude from linting entirely
  // ==========================================================================
  {
    ignores: [
      // Dependencies
      '**/node_modules/**',

      // Build outputs
      '**/dist/**',
      '**/out/**',
      '**/build/**',
      '**/*.tgz',

      // Testing & coverage
      '**/coverage/**',
      '*.lcov',

      // Framework-specific build folders
      '**/.next/**',
      '**/.turbo/**',
      '**/.expo/**',
      '**/web-build/**',

      // Mobile native folders (including board and android as requested)
      '**/ios/**',
      '**/android/**',
      '**/board/**',
      '**/.kotlin/**',
      '*.jks',
      '*.p8',
      '*.p12',
      '*.key',
      '*.mobileprovision',

      // TypeScript build info
      '*.tsbuildinfo',
      '**/*.tsbuildinfo',

      // Cache files
      '.eslintcache',
      '**/.cache/**',

      // IDE files
      '.idea/**',
      '**/.idea/**',
      '.vscode/*',

      // Deployment
      '.vercel/**',
      '**/.vercel/**',

      // Generated declaration files
      'next-env.d.ts',
      'expo-env.d.ts',

      // Logs
      '**/logs/**',
      '*.log',

      // This config package itself
      'packages/eslint-config/**',

      // Example/demo directories
      '**/example/**',

      // Database
      '**/drizzle/meta/**',

      // Unlovable starters (separate configs)
      'unlovable/starters/**',
    ],
  },

  // ==========================================================================
  // 2. BASE RECOMMENDED CONFIGURATIONS
  // ==========================================================================
  js.configs.recommended,
  ...tseslint.configs.recommended,
  eslintConfigPrettier,

  // ==========================================================================
  // 3. GLOBAL SETTINGS & UNIVERSAL RULES (Apply to both JS and TS)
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
        // Define global environments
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
      // TURBOREPO ENVIRONMENT VARIABLE SAFETY
      // ---------------------------------------------------------------------
      'turbo/no-undeclared-env-vars': 'error',

      // ---------------------------------------------------------------------
      // FUNCTION STRUCTURE & CONSISTENCY RULES
      // ---------------------------------------------------------------------

      /**
       * Enforce consistent function style:
       * - 'declaration' prefers function declarations over expressions
       * - Arrow functions are allowed as they're commonly used in callbacks
       *
       * Why: Ensures all functions follow a consistent pattern across the codebase.
       * Functions should be declared as:
       *   function myFunction() { }
       * or as arrow functions when appropriate:
       *   const myFunction = () => { }
       */
      'func-style': ['error', 'declaration', { allowArrowFunctions: true }],

      /**
       * Enforce arrow function body style to be 'as-needed'.
       * - When the function body is a single expression, use implicit return
       * - When there are multiple statements, use a block body
       *
       * Why: Keeps code concise and consistent.
       * Good: const add = (a, b) => a + b;
       * Good: const add = (a, b) => { const result = a + b; return result; };
       */
      'arrow-body-style': ['error', 'as-needed', { requireReturnForObjectLiteral: true }],

      /**
       * Require function expressions to have a name for better debugging.
       */
      'func-names': ['error', 'as-needed'],

      /**
       * Enforce consistent spacing before function parentheses.
       * - Anonymous functions: no space
       * - Named functions: no space
       * - Async arrow functions: no space
       *
       * Good: function foo() {}
       * Good: const foo = function() {};
       * Good: const foo = async() => {};
       */
      'space-before-function-paren': ['error', {
        anonymous: 'never',
        named: 'never',
        asyncArrow: 'always',
      }],

      // ---------------------------------------------------------------------
      // CODE QUALITY & HYGIENE
      // ---------------------------------------------------------------------

      /**
       * Allow console but only for warn, error, and info methods.
       * Console.log should be removed before committing.
       */
      'no-console': ['error', { allow: ['warn', 'error', 'info'] }],

      /**
       * Require strict equality (=== and !==) instead of loose equality (== and !=).
       * Null is allowed to be compared loosely for convenience.
       *
       * Why: Prevents type coercion bugs. '5' == 5 is true, '5' === 5 is false.
       */
      'eqeqeq': ['error', 'always', { null: 'ignore' }],

      /**
       * Require curly braces for all control statements.
       *
       * Why: Prevents bugs from dangling if-else statements.
       * Bad: if (condition) doSomething();
       * Good: if (condition) { doSomething(); }
       */
      'curly': ['error', 'all'],

      /**
       * Disallow the use of alert, confirm, and prompt.
       * These should be replaced with proper UI components.
       */
      'no-alert': 'error',

      /**
       * Disallow the use of debugger statements in production code.
       */
      'no-debugger': 'error',

      /**
       * Disallow eval() and similar methods.
       *
       * Why: eval() is dangerous and can lead to code injection attacks.
       */
      'no-eval': 'error',

      /**
       * Disallow extending native prototypes.
       *
       * Why: Modifying native prototypes can cause conflicts with other libraries.
       */
      'no-extend-native': 'error',

      /**
       * Disallow unnecessary function binding.
       *
       * Why: Unnecessary .bind() calls create extra overhead.
       */
      'no-extra-bind': 'error',

      /**
       * Disallow unnecessary labels.
       */
      'no-extra-label': 'error',

      /**
       * Disallow leading or trailing decimal points in numeric literals.
       *
       * Bad: const num = .5; const num = 5.;
       * Good: const num = 0.5; const num = 5;
       */
      'no-floating-decimal': 'error',

      /**
       * Disallow shorthand type conversions.
       *
       * Bad: const num = +foo;
       * Good: const num = Number(foo);
       */
      'no-implicit-coercion': ['error', {
        allow: ['!!', '+'],  // Allow boolean and numeric coercions in specific cases
      }],

      /**
       * Disallow the use of __iterator__.
       */
      'no-iterator': 'error',

      /**
       * Disallow unnecessary nested blocks.
       */
      'no-lone-blocks': 'error',

      /**
       * Disallow multiple spaces in code (except for alignment).
       */
      'no-multi-spaces': ['error', { ignoreEOLComments: true }],

      /**
       * Disallow multiline strings.
       *
       * Why: Multiline strings can be confusing about whitespace.
       * Use template literals instead.
       */
      'no-multi-str': 'error',

      /**
       * Disallow new operators for side effects.
       */
      'no-new': 'error',

      /**
       * Disallow use of new operator for Function object.
       */
      'no-new-func': 'error',

      /**
       * Disallow use of new operator for String, Number, and Boolean.
       *
       * Bad: const str = new String('hello');
       * Good: const str = String('hello');
       */
      'no-new-wrappers': 'error',

      /**
       * Disallow use of octal escape sequences in string literals.
       */
      'no-octal-escape': 'error',

      /**
       * Disallow reassigning function parameters.
       *
       * Why: Reassigning function parameters can lead to confusing code
       * and makes it hard to track variable values.
       */
      'no-param-reassign': ['error', {
        props: true,
        ignorePropertyModificationsFor: [
          'acc',    // Allow modification of accumulator in reduce
          'ctx',    // Allow modification of context objects
          'req',    // Allow modification of request objects
          'res',    // Allow modification of response objects
          'draft',  // Allow modification of Immer drafts
        ],
      }],

      /**
       * Disallow the use of __proto__.
       *
       * Why: __proto__ is deprecated and non-standard.
       */
      'no-proto': 'error',

      /**
       * Disallow assignment operators in return statements.
       *
       * Why: This can be confused with equality checks.
       * Bad: return foo = bar;
       * Good: const result = foo = bar; return result;
       */
      'no-return-assign': ['error', 'always'],

      /**
       * Disallow comparisons where both sides are exactly the same.
       */
      'no-self-compare': 'error',

      /**
       * Disallow use of comma operator.
       */
      'no-sequences': 'error',

      /**
       * Disallow unnecessary return await.
       *
       * Why: return await is redundant unless inside a try-catch.
       */
      'no-return-await': 'error',

      /**
       * Disallow redundant calls to .call() and .apply().
       */
      'no-useless-call': 'error',

      /**
       * Disallow unnecessary concatenation of literals or template literals.
       */
      'no-useless-concat': 'error',

      /**
       * Disallow unnecessary escape usage.
       */
      'no-useless-escape': 'error',

      /**
       * Require using named capture groups in regular expressions.
       *
       * Why: Named capture groups make regexes more readable.
       */
      'prefer-named-capture-group': 'warn',

      /**
       * Require using Error objects as Promise rejection reasons.
       */
      'prefer-promise-reject-errors': ['error', { allowEmptyReject: false }],

      /**
       * Disallow use of the RegExp constructor in favor of regular expression literals.
       */
      'prefer-regex-literals': ['error', { disallowRedundantWrapping: true }],

      /**
       * Require generator functions to contain yield.
       */
      'require-yield': 'error',

      /**
       * Enforce spacing around the * in generator functions.
       */
      'generator-star-spacing': ['error', { before: false, after: true }],

      /**
       * Enforce spacing around the * in yield* expressions.
       */
      'yield-star-spacing': ['error', { before: false, after: true }],

      // ---------------------------------------------------------------------
      // UNUSED IMPORTS PLUGIN - Remove all unused imports automatically
      // ---------------------------------------------------------------------

      /**
       * Disallow unused imports.
       *
       * Why: Keeps imports clean and removes dead code.
       * Auto-fixable: Yes, unused imports will be removed on fix.
       */
      'unused-imports/no-unused-imports': 'error',

      /**
       * Disallow unused variables but allow underscore prefix for intentionally unused.
       *
       * Why: Catches dead code while allowing patterns like (_, index) => ...
       */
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
      // IMPORT PLUGIN - Ensure proper import/export structure
      // ---------------------------------------------------------------------

      /**
       * Disallow non-import statements appearing before import statements.
       */
      'import/first': 'error',

      /**
       * Disallow duplicate exports.
       */
      'import/no-duplicates': 'error',

      /**
       * Disallow useless path segments in import paths.
       *
       * Bad: import foo from '.././foo';
       * Good: import foo from '../foo';
       */
      'import/no-useless-path-segments': 'error',

      /**
       * Enforce a convention in module import order.
       * 1. Built-in modules (fs, path)
       * 2. External modules (react, lodash)
       * 3. Internal modules (@repo/*)
       * 4. Relative imports
       * 5. Type imports
       */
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
  // 4. STRICT TYPE-SAFETY RULES - TypeScript specific (Type-aware)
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
      // UNUSED CODE ELIMINATION (TypeScript specific)
      // ---------------------------------------------------------------------

      /**
       * Disallow unused variables, functions, and class members.
       *
       * Configuration:
       * - vars: 'all' - Check all variables
       * - args: 'all' - Check all function arguments
       * - ignoreRestSiblings: false - Don't ignore rest siblings
       * - varsIgnorePattern: '^_' - Variables starting with _ are ignored
       * - argsIgnorePattern: '^_' - Arguments starting with _ are ignored
       * - caughtErrorsIgnorePattern: '^_' - Caught errors starting with _ are ignored
       */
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

      /**
       * Disallow unused private class members.
       */
      '@typescript-eslint/no-unused-private-class-members': 'error',

      /**
       * Disallow unused expressions.
       *
       * Why: Expressions that don't affect program state are usually mistakes.
       * Bad: myFunction; (should be myFunction();)
       * Good: const x = myFunction();
       */
      '@typescript-eslint/no-unused-expressions': ['error', {
        allowShortCircuit: true,
        allowTernary: true,
      }],

      // ---------------------------------------------------------------------
      // STRICT TYPE SAFETY - No implicit any
      // ---------------------------------------------------------------------

      /**
       * Disallow explicit use of 'any' type.
       *
       * Why: Using 'any' defeats TypeScript's type checking.
       * If you need a dynamic type, use 'unknown' and narrow it.
       */
      '@typescript-eslint/no-explicit-any': 'error',

      /**
       * Disallow unsafe assignment from 'any' typed values.
       */
      '@typescript-eslint/no-unsafe-assignment': 'error',

      /**
       * Disallow unsafe member access on 'any' typed values.
       */
      '@typescript-eslint/no-unsafe-member-access': 'error',

      /**
       * Disallow unsafe calls on 'any' typed values.
       */
      '@typescript-eslint/no-unsafe-call': 'error',

      /**
       * Disallow unsafe returns from 'any' typed values.
       */
      '@typescript-eslint/no-unsafe-return': 'error',

      /**
       * Disallow unsafe argument passing to functions.
       */
      '@typescript-eslint/no-unsafe-argument': 'error',

      /**
       * Disallow unsafe declaration merging.
       */
      '@typescript-eslint/no-unsafe-declaration-merging': 'error',

      /**
       * Disallow unsafe function types.
       */
      '@typescript-eslint/no-unsafe-function-type': 'error',

      /**
       * Disallow unsafe unary minus on enum values.
       */
      '@typescript-eslint/no-unsafe-enum-comparison': 'error',

      /**
       * Require promises to be awaited, returned, or handled properly.
       *
       * Why: Floating promises (promises that aren't awaited or handled)
       * can lead to unhandled promise rejections.
       */
      '@typescript-eslint/no-floating-promises': ['error', {
        ignoreVoid: true,
        ignoreIIFE: true,
      }],

      /**
       * Disallow awaiting values that are not Thenable.
       */
      '@typescript-eslint/await-thenable': 'error',

      /**
       * Disallow misused promises.
       *
       * Why: Prevents passing promises to places that don't expect them
       * (like if statements, for loops, etc.).
       */
      '@typescript-eslint/no-misused-promises': ['error', {
        checksConditionals: true,
        checksVoidReturn: true,
        checksSpreads: true,
      }],

      /**
       * Disallow confusing void expression.
       */
      '@typescript-eslint/no-confusing-void-expression': 'error',

      /**
       * Require async functions to be awaited.
       */
      '@typescript-eslint/require-await': 'error',

      /**
       * Require any function or method that returns a Promise to be marked async.
       */
      '@typescript-eslint/promise-function-async': ['error', {
        checkArrowFunctions: true,
        checkFunctionDeclarations: true,
        checkMethodDeclarations: true,
      }],

      /**
       * Enforce consistent usage of type assertions.
       *
       * Why: Use 'as' syntax consistently instead of angle-bracket syntax.
       * Bad: const x = <string>value;
       * Good: const x = value as string;
       */
      '@typescript-eslint/consistent-type-assertions': ['error', {
        assertionStyle: 'as',
        objectLiteralTypeAssertions: 'allow',
      }],

      /**
       * Enforce consistent usage of type imports.
       *
       * Why: Type imports should use 'import type' syntax for clarity.
       */
      '@typescript-eslint/consistent-type-imports': ['error', {
        prefer: 'type-imports',
        fixStyle: 'separate-type-imports',
        disallowTypeAnnotations: true,
      }],

      /**
       * Enforce the use of top-level import type qualifier when an import only has specifiers with inline type qualifiers.
       */
      '@typescript-eslint/no-import-type-side-effects': 'error',

      // ---------------------------------------------------------------------
      // FUNCTION STRUCTURE & RETURN TYPES
      // ---------------------------------------------------------------------

      /**
       * Require explicit return types on functions and class methods.
       *
       * Why: Explicit return types make the code more maintainable
       * and help catch bugs where the return type changes unexpectedly.
       *
       * Exceptions:
       * - allowExpressions: true - Arrow functions in expressions don't need return types
       * - allowTypedFunctionExpressions: true - Functions with typed parameters don't need return types
       * - allowHigherOrderFunctions: true - Functions returning functions don't need return types
       * - allowDirectConstAssertionInArrowFunctions: true - const assertions in arrow functions are allowed
       */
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

      /**
       * Require explicit return types on function expressions.
       */
      '@typescript-eslint/explicit-module-boundary-types': ['error', {
        allowTypedFunctionExpressions: true,
        allowHigherOrderFunctions: true,
      }],

      /**
       * Enforce consistent naming of type parameters.
       *
       * Why: Type parameters should use PascalCase and be descriptive.
       * Good: T, TKey, TValue
       * Bad: t, foo, x
       */
      '@typescript-eslint/naming-convention': [
        'error',
        {
          // Type parameters should be PascalCase
          selector: 'typeParameter',
          format: ['PascalCase'],
          leadingUnderscore: 'forbid',
          trailingUnderscore: 'forbid',
        },
        {
          // Interfaces should be PascalCase with 'I' prefix optional
          selector: 'interface',
          format: ['PascalCase'],
          custom: {
            regex: '^I[A-Z]',
            match: false,
          },
        },
        {
          // Type aliases should be PascalCase
          selector: 'typeAlias',
          format: ['PascalCase'],
        },
        {
          // Enums should be PascalCase
          selector: 'enum',
          format: ['PascalCase'],
        },
        {
          // Enum members should be UPPER_CASE
          selector: 'enumMember',
          format: ['UPPER_CASE'],
        },
        {
          // Functions should be camelCase or PascalCase (for components)
          selector: 'function',
          format: ['camelCase', 'PascalCase'],
          leadingUnderscore: 'allow',
        },
        {
          // Variables should be camelCase or UPPER_CASE for constants
          selector: 'variable',
          format: ['camelCase', 'UPPER_CASE'],
          leadingUnderscore: 'allow',
          trailingUnderscore: 'allow',
        },
        {
          // Parameters should be camelCase, underscore prefix allowed for unused
          selector: 'parameter',
          format: ['camelCase'],
          leadingUnderscore: 'allow',
        },
        {
          // Class members should be camelCase
          selector: 'classMethod',
          format: ['camelCase'],
          leadingUnderscore: 'allow',
        },
        {
          // Class properties should be camelCase
          selector: 'classProperty',
          format: ['camelCase'],
          leadingUnderscore: 'allow',
        },
      ],

      /**
       * Require all enum members to be literal values.
       */
      '@typescript-eslint/prefer-enum-initializers': 'error',

      /**
       * Enforce the use of Array.prototype.find() over Array.prototype.filter()
       * followed by [0] when looking for a single result.
       */
      '@typescript-eslint/prefer-find': 'error',

      /**
       * Enforce using nullish coalescing operator instead of logical chaining.
       *
       * Why: ?? is safer than || for default values (0 and '' are falsy).
       * Bad: const value = foo || 'default';
       * Good: const value = foo ?? 'default';
       */
      '@typescript-eslint/prefer-nullish-coalescing': ['error', {
        allowPrimitive: true,
      }],

      /**
       * Enforce using optional chaining instead of chained logical ands.
       *
       * Bad: foo && foo.bar && foo.bar.baz;
       * Good: foo?.bar?.baz;
       */
      '@typescript-eslint/prefer-optional-chain': 'error',

      /**
       * Require using Error objects as Promise rejection reasons.
       */
      '@typescript-eslint/prefer-promise-reject-errors': 'error',

      /**
       * Enforce the use of String#startsWith and String#endsWith.
       */
      '@typescript-eslint/prefer-string-starts-ends-with': 'error',

      /**
       * Enforce using @ts-expect-error over @ts-ignore.
       *
       * Why: @ts-expect-error will error if the suppression is no longer needed,
       * helping to keep the codebase clean.
       */
      '@typescript-eslint/prefer-ts-expect-error': 'error',

      /**
       * Require boolean literals to be in boolean expressions.
       *
       * Why: Prevents unnecessary comparisons like if (x === true).
       * Bad: if (x === true)
       * Good: if (x)
       */
      '@typescript-eslint/strict-boolean-expressions': ['error', {
        allowNullableBoolean: true,
        allowNullableString: true,
        allowNullableNumber: true,
        allowAny: false,
      }],

      /**
       * Require switch-case statements to be exhaustive.
       *
       * Why: Ensures all cases are handled when switching on union types.
       */
      '@typescript-eslint/switch-exhaustiveness-check': ['error', {
        allowDefaultCaseForExhaustiveSwitch: false,
        requireDefaultForNonUnion: true,
      }],

      // ---------------------------------------------------------------------
      // BEST PRACTICES
      // ---------------------------------------------------------------------

      /**
       * Enforce consistent array type definitions.
       *
       * Use: T[] for simple types, Array<T> for complex types
       */
      '@typescript-eslint/array-type': ['error', {
        default: 'array-simple',
        readonly: 'array-simple',
      }],

      /**
       * Disallow @ts-comment directives without descriptions.
       */
      '@typescript-eslint/ban-ts-comment': ['error', {
        'ts-expect-error': {
          descriptionFormat: '^: .+$',
        },
        'ts-ignore': true,  // Completely disallow @ts-ignore
        'ts-nocheck': true,  // Completely disallow @ts-nocheck
        'ts-check': false,
        minimumDescriptionLength: 10,
      }],

      /**
       * Disallow empty functions.
       *
       * Why: Empty functions are usually placeholders that should be implemented.
       */
      '@typescript-eslint/no-empty-function': ['error', {
        allow: ['arrowFunctions', 'methods'],
      }],

      /**
       * Disallow unnecessary non-null assertions.
       *
       * Why: Non-null assertions (!) override TypeScript's safety checks.
       */
      '@typescript-eslint/no-extra-non-null-assertion': 'error',

      /**
       * Disallow unnecessary type arguments.
       */
      '@typescript-eslint/no-unnecessary-type-arguments': 'error',

      /**
       * Disallow unnecessary type constraints.
       */
      '@typescript-eslint/no-unnecessary-type-constraint': 'error',

      /**
       * Disallow unused type parameters.
       */
      '@typescript-eslint/no-unnecessary-type-parameters': 'error',

      /**
       * Disallow non-null assertions in the left side of assignments.
       */
      '@typescript-eslint/no-non-null-asserted-optional-chain': 'error',

      /**
       * Disallow non-null assertions using the ! postfix operator.
       */
      '@typescript-eslint/no-non-null-assertion': 'warn',

      /**
       * Disallow the use of parameter properties in class constructors.
       */
      '@typescript-eslint/parameter-properties': 'off',

      /**
       * Enforce returning after a callback.
       */
      '@typescript-eslint/return-await': ['error', 'always'],

      /**
       * Restrict which types can be used in type assertions.
       *
       * Why: Prevents assertions to primitive types that are usually mistakes.
       */
      '@typescript-eslint/restrict-template-expressions': ['error', {
        allowAny: false,
        allowBoolean: true,
        allowNullish: true,
        allowNumber: true,
        allowRegExp: true,
        allowNever: false,
      }],

      /**
       * Enforce template literal expressions to be of string type.
       */
      '@typescript-eslint/restrict-plus-operands': ['error', {
        allowAny: false,
        allowBoolean: false,
        allowNullish: false,
        allowNumberAndString: true,
        allowRegExp: false,
        skipCompoundAssignments: false,
      }],

      /**
       * Enforce consistent brace style for blocks.
       */
      '@typescript-eslint/brace-style': ['error', '1tbs', { allowSingleLine: false }],

      /**
       * Enforce consistent comma spacing.
       */
      '@typescript-eslint/comma-spacing': ['error', { before: false, after: true }],

      /**
       * Enforce consistent default parameters.
       */
      '@typescript-eslint/default-param-last': 'error',

      /**
       * Enforce dot notation for property access.
       */
      '@typescript-eslint/dot-notation': ['error', {
        allowKeywords: true,
        allowPattern: '',
      }],

      /**
       * Enforce consistent function spacing.
       */
      '@typescript-eslint/func-call-spacing': ['error', 'never'],

      /**
       * Enforce consistent indentation.
       */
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

      /**
       * Enforce consistent linebreaks.
       */
      '@typescript-eslint/lines-between-class-members': ['error', 'always', {
        exceptAfterSingleLine: true,
      }],

      /**
       * Require empty lines before/after comments.
       */
      '@typescript-eslint/lines-around-comment': 'off',

      /**
       * Disallow unnecessary parentheses.
       */
      '@typescript-eslint/no-extra-parens': ['error', 'functions'],

      /**
       * Disallow unnecessary semicolons.
       */
      '@typescript-eslint/no-extra-semi': 'error',

      /**
       * Enforce consistent member delimiter style.
       */
      '@typescript-eslint/member-delimiter-style': ['error', {
        multiline: {
          delimiter: 'semi',
          requireLast: true,
        },
        singleline: {
          delimiter: 'semi',
          requireLast: false,
        },
        multilineDetection: 'brackets',
      }],

      /**
       * Enforce consistent member ordering.
       */
      '@typescript-eslint/member-ordering': ['error', {
        default: [
          // Fields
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
          // Constructors
          'public-constructor',
          'protected-constructor',
          'private-constructor',
          // Methods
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

      /**
       * Enforce consistent method signature style.
       */
      '@typescript-eslint/method-signature-style': ['error', 'property'],

      /**
       * Require consistent spacing around type annotations.
       */
      '@typescript-eslint/type-annotation-spacing': ['error', {
        before: false,
        after: true,
        overrides: {
          arrow: {
            before: true,
            after: true,
          },
        },
      }],

      /**
       * Enforce unbound methods to be called with their expected scope.
       */
      '@typescript-eslint/unbound-method': ['error', {
        ignoreStatic: true,
      }],

      /**
       * Enforce void expressions to appear in statement position.
       */
      '@typescript-eslint/no-confusing-void-expression': ['error', {
        ignoreArrowShorthand: true,
        ignoreVoidOperator: true,
      }],

      /**
       * Disallow duplicate class members.
       */
      '@typescript-eslint/no-duplicate-class-members': 'error',

      /**
       * Disallow duplicate enum member values.
       */
      '@typescript-eslint/no-duplicate-enum-values': 'error',

      /**
       * Disallow duplicate type-constituents.
       */
      '@typescript-eslint/no-duplicate-type-constituents': 'error',

      /**
       * Disallow dynamic delete.
       */
      '@typescript-eslint/no-dynamic-delete': 'error',

      /**
       * Disallow empty object types.
       */
      '@typescript-eslint/no-empty-object-type': 'error',

      /**
       * Disallow accidentally using the "in" operator with primitive types.
       */
      '@typescript-eslint/no-misused-in-literal-check': 'error',

      /**
       * Disallow using the spread operator on sparse arrays.
       */
      '@typescript-eslint/no-misused-spread': 'error',

      /**
       * Disallow confusing line comments after code.
       */
      '@typescript-eslint/no-mixed-enums': 'error',

      /**
       * Disallow namespace usage.
       */
      '@typescript-eslint/no-namespace': 'error',

      /**
       * Disallow require statements except in import statements.
       */
      '@typescript-eslint/no-require-imports': 'error',

      /**
       * Disallow type aliases.
       */
      '@typescript-eslint/no-type-alias': 'off',

      /**
       * Disallow unnecessary boolean literal comparisons.
       */
      '@typescript-eslint/no-unnecessary-boolean-literal-compare': 'error',

      /**
       * Disallow unnecessary conditionals.
       */
      '@typescript-eslint/no-unnecessary-condition': 'error',

      /**
       * Disallow unnecessary module qualification.
       */
      '@typescript-eslint/no-unnecessary-qualifier': 'error',

      /**
       * Disallow unnecessary template expressions.
       */
      '@typescript-eslint/no-unnecessary-template-expression': 'error',

      /**
       * Disallow empty tuple types.
       */
      '@typescript-eslint/no-empty-object-type': 'error',

      /**
       * Enforce void expressions to appear in statement position.
       */
      '@typescript-eslint/void-init': 'off',
    },
  },

  // ==========================================================================
  // 5. CONFIGURATION FILES & SCRIPTS - Relaxed rules for config files
  // ==========================================================================
  {
    files: [
      '**/*.config.{js,ts,mjs}',
      '**/scripts/**/*.{js,ts}',
      '**/drizzle.config.ts',
      '**/metro.config.js',
    ],
    rules: {
      // Allow console in config files
      'no-console': 'off',
      // Allow explicit any in config files
      '@typescript-eslint/no-explicit-any': 'off',
      // Allow looser return types
      '@typescript-eslint/explicit-function-return-type': 'off',
    },
  },

  // ==========================================================================
  // 6. TEST FILES - Special rules for test files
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
      // Allow longer tests
      'max-lines-per-function': 'off',
      // Allow console in tests
      'no-console': 'off',
      // Allow explicit any in test setup
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
);
