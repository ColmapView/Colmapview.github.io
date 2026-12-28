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
    ['components/row.ts', 'void import(`../dataset/media/urlImageFiles`);', 'dataset'],
    ['components/row.ts', "import '../dataset/media/zipImageFiles.js';", 'dataset'],
    ['components/row.ts', "import '../dataset/media/datasetSourceAdapters';", 'dataset'],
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
    ['dataset/read.ts', "import './media/urlImageFiles';"],
    ['App.tsx', "import './components/layout/AppLayout';"],
  ])('allows %s: %s', async (file, source) => {
    expect(await lint(file, source)).toEqual([]);
  });
});

describe('production declaration names', () => {
  it.each([
    ['components/gallery/row.tsx', 'export default function galleryRow() { return <li />; }', 'component'],
    ['components/Panel.tsx', 'export const panel = (open: boolean) => open ? <><aside /></> : null;', 'component'],
    ['components/Panel.tsx', 'function panel() { if (visible) return <aside />; return null; } export default panel;', 'component'],
    ['components/Row.tsx', "import { memo as cached } from 'react'; export const row = cached(function Row() { return <li />; });", 'component'],
    ['components/Field.tsx', "import * as React from 'react'; export const field = React.forwardRef<HTMLInputElement>((_, ref) => <input ref={ref} />);", 'component'],
    ['components/Boundary.tsx', "import { Component } from 'react'; export class boundary extends Component { render() { return null; } }", 'component'],
    ['hooks/selection.ts', "import { useState } from 'react'; export function Selection() { return useState(0); }", 'hook'],
    ['hooks/selection.ts', "import React from 'react'; export const selection = () => React.useState(0);", 'hook'],
    ['hooks/selection.ts', "import { useCamera } from './useCamera'; export const useCamera_id = () => useCamera().id;", 'hook'],
    ['utils/labels.ts', 'export function FormatLabel(id: number) { return String(id); }', 'identifier'],
    ['utils/labels.ts', 'export const format_label = (id: number) => String(id);', 'identifier'],
    ['utils/labels.ts', 'export function nextId() { let next_id = 1; return ++next_id; }', 'identifier'],
  ])('rejects %s: %s', async (file, source, role) => {
    expect(await lint(file, source)).toContain(`viewer/naming/${role}`);
  });

  it.each([
    ['components/Row.tsx', `
      import { useState } from 'react';
      function renderLabel(id: number) { return <b>{id}</b>; }
      export function Row() {
        const [id] = useState(1);
        return <li>{renderLabel(id)}</li>;
      }
    `],
    ['components/Field.tsx', `
      import { memo, forwardRef } from 'react';
      export const Field = memo(forwardRef<HTMLInputElement>((_, ref) => <input ref={ref} />));
    `],
    ['components/Counter.tsx', "import { useEffect } from 'react'; export function Counter() { useEffect(() => report(), []); return null; }"],
    ['hooks/selection.ts', "import { useState } from 'react'; export const useSelection = () => useState(0);"],
    ['hooks/selection.ts', "import { useState as state } from 'react'; export function useSelection() { return state(0); }"],
    ['components/labels.tsx', 'export function makeLabel(id: number) { return () => <span>{id}</span>; }'],
    ['hooks/labels.ts', 'export function labelForId(id: number) { const labelText = String(id); return labelText; }'],
    ['utils/labels.ts', 'export const LABEL_SIZE = 4; export const LabelKind = { short: 0, long: 1 };'],
    ['utils/labels.test.ts', 'export const sample_label = "fixture";'],
    ['test/labels.ts', 'export const sample_label = "fixture";'],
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
      import { STORAGE_KEYS as keys } from '../core/migration';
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
