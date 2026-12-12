import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint();

async function lint(file: string, source: string) {
  const [result] = await eslint.lintText(source, { filePath: `src/${file}` });
  return result.messages.map(({ ruleId, messageId, message }) => `${ruleId}/${messageId ?? message}`);
}

describe('viewer dependency direction', () => {
  it.each([
    ['parsers/format/a/b/read.ts', "import '../../../../components/layout/AppLayout.tsx';", 'components'],
    ['store/actions/update.ts', "export { View as Render } from '@/components/View';", 'components'],
    ['archive/read.ts', "export * from '../hooks/../components';", 'components'],
    ['dataset/video/frame.ts', "void import('/src/components/Player.js?raw');", 'components'],
    ['wasm/load.ts', 'void import(`../components/${name}.tsx`);', 'components'],
    ['splat/types.ts', "export type UI = import('@/components/View').Props;", 'components'],
    ['utils/histogram.ts', "const modulePath = '../components/modals/chart'; void import(modulePath);", 'components'],
    ['parsers/read.ts', "import 'react/jsx-runtime';", 'ui'],
    ['parsers/read.ts', "void import('@/hooks/useSelection');", 'ui'],
    ['parsers/format.tsx', 'export function Preview() { return <div />; }', 'ui'],
    ['dataset/access.ts', "export * from 'react-dom/client';", 'ui'],
    ['components/gallery/row.ts', "export * from '@/utils/imageFileUtils.ts';", 'dataset'],
    ['components/row.ts', 'void import(`../utils/urlImageFiles`);', 'dataset'],
    ['components/row.ts', "import '../utils/zipImageFiles.js';", 'dataset'],
    ['components/row.ts', "import '../dataset/datasetSourceAdapters';", 'dataset'],
    ['components/row.ts', "export { getDatasetManager as getImages } from '../dataset/index';", 'dataset'],
    ['components/row.ts', "import { DatasetManager as Reader } from '../dataset'; export const reader = new Reader();", 'dataset'],
  ])('rejects %s: %s', async (file, source, boundary) => {
    expect(await lint(file, source)).toEqual([`viewer/module-boundaries/${boundary}`]);
  });

  it.each([
    ['parsers/read.ts', "import '../utils/imageDimensions'; import 'vendor/components/parser';"],
    ['components/row.ts', "export { useDataset, type DatasetManager } from '../dataset';"],
    ['components/row.ts', "import '../dataset/video/cachedCameraVideo'; import './components/label';"],
    ['dataset/index.ts', "export { useMemo } from 'react';"],
    ['dataset/read.ts', "import '../utils/urlImageFiles';"],
    ['App.tsx', "import './components/layout/AppLayout';"],
  ])('allows %s: %s', async (file, source) => {
    expect(await lint(file, source)).toEqual([]);
  });
});

describe('registered persistent settings', () => {
  it.each([
    "window.localStorage.setItem('unregistered', value);",
    "const key = 'other'; globalThis.localStorage?.getItem(key);",
    "localStorage['orphan'] = value;",
    "const STORAGE_KEYS = { ui: 'other' }; localStorage.removeItem(STORAGE_KEYS.ui);",
    "export function save(storage = localStorage) { storage.setItem('profile', value); }",
    "import { persist as save } from 'zustand/middleware'; save(create, { name: 'unregistered' });",
    "import * as z from 'zustand/middleware'; const options = { name: `other` }; z.persist(create, options);",
  ])('rejects %s', async source => {
    expect(await lint('store/stores/view.ts', source)).toEqual(['viewer/storage-keys/registry']);
  });

  it('recognizes registry aliases, injected storage, and unrelated APIs', async () => {
    expect(await lint('store/stores/view.ts', `
      import { STORAGE_KEYS as keys } from '../migration';
      import { persist } from 'zustand/middleware';
      persist(create, { name: keys.ui });
      const key = keys.profiles;
      export function save(storage = localStorage) { storage.setItem(key, value); }
      window.localStorage.removeItem(keys.theme);
      cache.setItem('transient', value);
      sessionStorage.getItem('attempt');
    `)).toEqual([]);
  });
});
