const declarations = ['describe', 'suite', 'it', 'test'];
const unitLocation = 'Put Vitest suites and cases beside their subject in src/**/*.test.ts or src/**/*.test.tsx.';
const browserFiles = ['e2e/**/*.{ts,tsx}', 'scripts/deployment/tests/**/*.{ts,tsx}'];

export default [
  {
    files: ['**/*.{ts,tsx}', 'src/**/*.{js,jsx,mjs,cjs,mts,cts}', 'scripts/**/*.mjs'],
    ignores: ['src/**/*.test.{ts,tsx}'],
    rules: {
      // Vitest exposes globals too. Keep vi, expect and lifecycle imports available to helpers.
      'no-restricted-globals': ['error', ...declarations.map(name => ({ name, message: unitLocation }))],
      'no-restricted-imports': ['error', { name: 'vitest', importNames: declarations, message: unitLocation }],
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    ignores: browserFiles,
    rules: {
      'no-restricted-syntax': ['error', {
        selector: 'ImportDeclaration[source.value="@playwright/test"] > ImportSpecifier[imported.name="test"]',
        message: 'Put browser specs in e2e/ or deployment smoke tests in scripts/deployment/tests/.',
      }],
    },
  },
  {
    files: browserFiles,
    rules: {
      'no-restricted-syntax': ['error', {
        selector: 'CallExpression[callee.property.name="waitForTimeout"], CallExpression[callee.property.value="waitForTimeout"]',
        message: 'Wait for a locator expectation or poll an observable condition instead of sleeping.',
      }],
    },
  },
];
