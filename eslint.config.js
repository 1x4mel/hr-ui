import js from '@eslint/js'
import pluginVue from 'eslint-plugin-vue'
import globals from 'globals'

// ESLint flat config for hr-ui (Vue 3 SPA, no-semi style, browser + vitest env).
// Rules tuned to match the existing hand-written style to avoid noisy churn.
export default [
  {
    ignores: [
      'node_modules/**',
      'dist/**',
      'test-results/**',
      'playwright-report/**',
      'e2e-results.json',
      'e2e-report.json',
    ],
  },

  // Base JS recommended rules.
  js.configs.recommended,

  // Vue 3 recommended rules.
  ...pluginVue.configs['flat/recommended'],

  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.browser,
      },
    },
    rules: {
      // Project convention: single quotes, no semicolons, 2-space indent.
      // vue/recommended enforces the important template/style rules.
      'quotes': ['error', 'single', { avoidEscape: true }],
      'semi': ['error', 'never'],
      'indent': ['error', 2, { SwitchCase: 1 }],

      // Single-word view/component names are intentional (Login, Profile, Dashboard…).
      'vue/multi-word-component-names': 'off',
      // Match Vue's attribute ordering to the existing code.
      'vue/attributes-order': 'warn',
      // Keep max-len lenient — long JSDoc / template lines are common.
      'max-len': 'off',

      // Allow intentional empty catch blocks (used for graceful degradation).
      'no-empty': ['error', { allowEmptyCatch: true }],
      // console.* is used deliberately for CSRF/session diagnostics.
      'no-console': 'off',
      // Trailing commas are used throughout.
      'comma-dangle': ['error', 'only-multiline'],
    },
  },

  // Node-based config files (vite.config.js, playwright.config.js): allow
  // Node globals like `process`.
  {
    files: ['vite.config.js', 'playwright.config.js'],
    languageOptions: {
      globals: { ...globals.node },
    },
  },

  // Test files: vitest globals (describe/it/expect/vi).
  {
    files: ['**/*.test.js', '**/*.spec.js', 'e2e/**/*.js', 'tests/**'],
    languageOptions: {
      globals: {
        ...globals.node,
        describe: 'readonly',
        it: 'readonly',
        test: 'readonly',
        expect: 'readonly',
        beforeEach: 'readonly',
        afterEach: 'readonly',
        beforeAll: 'readonly',
        afterAll: 'readonly',
        vi: 'readonly',
      },
    },
  },
]
