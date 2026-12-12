import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint();

async function lint(filePath: string, source: string) {
  const [result] = await eslint.lintText(source, { filePath });
  return result.messages.map(({ ruleId }) => ruleId);
}

describe('test discovery and browser synchronization', () => {
  it.each([
    ['src/hooks/load.spec.ts', "import { it as check } from 'vitest'; check('loads', run);", 'no-restricted-imports'],
    ['src/hooks/load.test.js', "describe('loader', run);", 'no-restricted-globals'],
    ['tests/loader.test.ts', "test.each(cases)('loads', run);", 'no-restricted-globals'],
    ['src/hooks/load.test.ts', "import { test } from '@playwright/test'; test('loads', run);", 'no-restricted-syntax'],
    ['e2e/loader.spec.ts', 'await page.waitForTimeout(500);', 'no-restricted-syntax'],
    ['e2e/fixtures/loading.ts', "await frame['waitForTimeout'](delay);", 'no-restricted-syntax'],
  ])('rejects %s: %s', async (file, source, rule) => {
    expect(await lint(file, source)).toEqual([rule]);
  });

  it.each([
    ['src/hooks/load.test.ts', "import { it } from 'vitest'; it('loads', run);"],
    ['src/components/Panel.test.tsx', "describe('panel', run);"],
    ['src/test/setup.ts', "import { vi } from 'vitest'; vi.useRealTimers();"],
    ['src/utils/parse.ts', 'export const valid = (value: string) => /ok/.test(value);'],
    ['e2e/loader.spec.ts', "import { test } from './fixtures/test-fixtures'; test.setTimeout(5000); await expect(button).toBeVisible();"],
    ['scripts/deployment/tests/viewer.spec.ts', "import { test } from '@playwright/test'; test('loads', run);"],
    ['scripts/wasm/build.test.mjs', "import test from 'node:test'; test('builds', () => {});"],
  ])('allows %s: %s', async (file, source) => {
    expect(await lint(file, source)).toEqual([]);
  });
});
