import js from '@eslint/js';
import eslintConfigPrettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';
import pluginReactHooks from 'eslint-plugin-react-hooks';
import pluginReact from 'eslint-plugin-react';
import globals from 'globals';
import pluginNext from '@next/eslint-plugin-next';
import { config as baseConfig } from './base.js';

/**
 * ============================================================================
 * NEXT.JS ESLINT CONFIGURATION FOR @repo/eslint-config
 * ============================================================================
 *
 * Extends the strict base config with Next.js and React specific rules.
 *
 * @type {import("eslint").Linter.Config[]}
 * ============================================================================
 */

export const nextJsConfig = [
  ...baseConfig,

  // ==========================================================================
  // 1. NEXT.JS IGNORES
  // ==========================================================================
  {
    ignores: [
      '.next/**',
      '**/.next/**',
      'out/**',
      '**/out/**',
      'build/**',
      '**/build/**',
      'next-env.d.ts',
      '**/next-env.d.ts',
    ],
  },

  // ==========================================================================
  // 2. BASE RECOMMENDED (re-apply for Next.js context)
  // ==========================================================================
  js.configs.recommended,
  eslintConfigPrettier,
  ...tseslint.configs.recommended,

  // ==========================================================================
  // 3. REACT CONFIGURATION
  // ==========================================================================
  {
    ...pluginReact.configs.flat.recommended,
    languageOptions: {
      ...pluginReact.configs.flat.recommended.languageOptions,
      globals: {
        ...globals.serviceworker,
        ...globals.browser,
      },
    },
  },

  // ==========================================================================
  // 4. REACT HOOKS CONFIGURATION
  // ==========================================================================
  {
    plugins: {
      'react-hooks': pluginReactHooks,
    },
    settings: {
      react: { version: 'detect' },
    },
    rules: {
      ...pluginReactHooks.configs.recommended.rules,
      // React scope no longer necessary with new JSX transform
      'react/react-in-jsx-scope': 'off',
    },
  },

  // ==========================================================================
  // 5. REACT FILE OVERRIDES - Relax some TypeScript rules for React components
  // ==========================================================================
  {
    files: ['**/*.tsx', '**/*.jsx'],
    rules: {
      /**
       * Relax explicit return type requirement for React components.
       * React components as arrow functions with typed props don't need explicit return types.
       */
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/explicit-module-boundary-types': 'off',
    },
  },

  // ==========================================================================
  // 5. NEXT.JS PLUGIN CONFIGURATION
  // ==========================================================================
  {
    plugins: {
      '@next/next': pluginNext,
    },
    rules: {
      ...pluginNext.configs.recommended.rules,
      ...pluginNext.configs['core-web-vitals'].rules,

      // Override: Allow console in Next.js development
      'no-console': ['error', { allow: ['warn', 'error', 'info', 'log'] }],
    },
  },

  // ==========================================================================
  // 6. NEXT.JS SPECIFIC RULES
  // ==========================================================================
  {
    rules: {
      // ---------------------------------------------------------------------
      // REACT BEST PRACTICES
      // ---------------------------------------------------------------------

      /**
       * Enforce function components to be arrow functions or function declarations consistently.
       * Using arrow functions for consistency with TypeScript arrow function types.
       */
      'react/function-component-definition': ['error', {
        namedComponents: 'arrow-function',
        unnamedComponents: 'arrow-function',
      }],

      /**
       * Disallow dangerous JSX props (dangerouslySetInnerHTML).
       */
      'react/no-danger': 'error',

      /**
       * Disallow usage of setState in componentDidMount.
       */
      'react/no-did-mount-set-state': 'error',

      /**
       * Disallow usage of setState in componentDidUpdate.
       */
      'react/no-did-update-set-state': 'error',

      /**
       * Disallow direct mutation of this.state.
       */
      'react/no-direct-mutation-state': 'error',

      /**
       * Disallow usage of findDOMNode.
       */
      'react/no-find-dom-node': 'error',

      /**
       * Disallow usage of isMounted.
       */
      'react/no-is-mounted': 'error',

      /**
       * Disallow multiple component definition per file.
       */
      'react/no-multi-comp': ['error', { ignoreStateless: true }],

      /**
       * Disallow usage of shouldComponentUpdate when extending React.PureComponent.
       */
      'react/no-redundant-should-component-update': 'error',

      /**
       * Disallow using ReactDOM.render return value.
       */
      'react/no-render-return-value': 'error',

      /**
       * Disallow usage of setState in componentWillUpdate.
       */
      'react/no-will-update-set-state': 'error',

      /**
       * Enforce ES5 or ES6 class for React components.
       */
      'react/prefer-es6-class': ['error', 'always'],

      /**
       * Enforce stateless React components to be written as functions.
       */
      'react/prefer-stateless-function': ['error', { ignorePureComponents: true }],

      /**
       * Prevent extra closing tags for components without children.
       */
      'react/self-closing-comp': ['error', {
        component: true,
        html: true,
      }],

      /**
       * Enforce style prop value is an object.
       */
      'react/style-prop-object': 'error',

      /**
       * Enforce void DOM elements to not have children.
       */
      'react/void-dom-elements-no-children': 'error',

      /**
       * Enforce JSX closing bracket location.
       */
      'react/jsx-closing-bracket-location': ['error', 'tag-aligned'],

      /**
       * Enforce the closing tag location for multi-line JSX elements.
       */
      'react/jsx-closing-tag-location': 'error',

      /**
       * Disallow unnecessary JSX expressions when literals alone are sufficient.
       */
      'react/jsx-curly-brace-presence': ['error', {
        props: 'never',
        children: 'never',
        propElementValues: 'always',
      }],

      /**
       * Enforce shorthand or standard form for React fragments.
       */
      'react/jsx-fragments': ['error', 'syntax'],

      /**
       * Enforce event handler naming conventions in JSX.
       */
      'react/jsx-handler-names': ['error', {
        eventHandlerPrefix: 'handle',
        eventHandlerPropPrefix: 'on',
        checkLocalVariables: true,
        checkInlineFunction: true,
      }],

      /**
       * Validate JSX indentation (disabled, handled by prettier).
       */
      'react/jsx-indent': 'off',

      /**
       * Disallow usage of .bind() and arrow functions in JSX props.
       */
      'react/jsx-no-bind': ['error', {
        allowArrowFunctions: true,
        allowBind: false,
        ignoreRefs: true,
        allowFunctions: false,
      }],

      /**
       * Disallow duplicate props in JSX elements.
       */
      'react/jsx-no-duplicate-props': ['error', { ignoreCase: true }],

      /**
       * Disallow React to be incorrectly marked as unused.
       */
      'react/jsx-uses-react': 'off',

      /**
       * Disallow variables to be incorrectly marked as unused in JSX.
       */
      'react/jsx-uses-vars': 'error',

      // ---------------------------------------------------------------------
      // REACT HOOKS RULES
      // ---------------------------------------------------------------------

      /**
       * Enforce rules of hooks - only call hooks from React functions.
       */
      'react-hooks/rules-of-hooks': 'error',

      /**
       * Enforce exhaustive dependencies in useEffect and other hooks.
       */
      'react-hooks/exhaustive-deps': 'error',

      // ---------------------------------------------------------------------
      // NEXT.JS SPECIFIC RULES
      // ---------------------------------------------------------------------

      /**
       * Enforce using next/script for loading external scripts.
       */
      '@next/next/no-sync-scripts': 'error',

      /**
       * Ensure <img> elements use width and height attributes or unsized attribute.
       */
      '@next/next/no-img-element': 'warn',

      /**
       * Ensure no HTML links for pages within the application.
       */
      '@next/next/no-html-link-for-pages': 'error',

      /**
       * Prevent usage of <head> element directly.
       */
      '@next/next/no-head-element': 'error',

      /**
       * Prevent usage of <title> element directly in _document.js.
       */
      '@next/next/no-title-in-document-head': 'error',

      /**
       * Prevent usage of styled-jsx CSS in _document.js.
       */
      '@next/next/no-styled-jsx-in-document': 'error',
    },
  },
];
