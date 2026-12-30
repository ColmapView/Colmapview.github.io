import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'
import viewer from './scripts/viewerRules.mjs'
import testPractices from './scripts/testPractices.mjs'

export default defineConfig([
  globalIgnores([
    '.tmp/**',
    '.playwright-cli/**',
    'dist',
    'colmap-wasm',
    'coverage',
    'playwright-report',
    'test-results',
    'vendor',
    'tests/pycolmap/.venv/**',
    'tests/pycolmap/fixtures/**',
    'formal/.lake/**',
    'public/wasm/**',
    'public/gif.worker.js',
  ]),
  {
    files: ['scripts/**/*.mjs', '*.config.js'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['scripts/deployment/github-share-redirect.mjs'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        caughtErrorsIgnorePattern: '^_',
      }],
      'no-restricted-properties': ['error', {
        object: 'AbortSignal',
        property: 'any',
        message: 'Use anySignal() from src/utils/abortSignals: AbortSignal.any is missing on Safari/iOS < 17.4.',
      }, {
        object: 'AbortSignal',
        property: 'timeout',
        message: 'Use timeoutSignal() from src/utils/abortSignals: AbortSignal.timeout is missing on Safari/iOS < 16.',
      }],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    plugins: { viewer },
    rules: {
      'viewer/module-boundaries': 'error',
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/test/**', '**/*.{test,spec}.{ts,tsx}'],
    rules: {
      'viewer/storage-keys': 'error',
      'viewer/naming': 'error',
    },
  },
  {
    files: ['src/components/gallery/useImageGalleryVirtualizers.ts'],
    rules: {
      'react-hooks/incompatible-library': 'off',
    },
  },
  {
    files: ['**/*.{test,spec}.{ts,tsx}', 'tests/**/*.ts', 'e2e/**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
  ...testPractices,
])
