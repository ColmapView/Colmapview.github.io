import type { CSSProperties } from 'react';
import { Z_INDEX } from '../../theme/zIndex';
import type { SplatFileSource } from '../../types/colmap';
import { getSplatDeviceHint, type SplatDeviceHint } from '../../splat/loadingPolicy';

export interface SplatPickerItem {
  id: string;
  name: string;
  sizeLabel: string;
  warning: string | null;
}

// Row classes for the picker. This project has NO Tailwind — only the hand-written
// utilities in src/index.css exist — so use the hyphen-form hover utility
// (`hover-ds-hover`) and `flex-shrink-0`. Tailwind-style `hover:bg-*` and
// `shrink-0` are silent no-ops here (see the no-tailwind project note).
export const SPLAT_PICKER_NONE_ROW_CLASS =
  'text-left px-3 py-2 rounded text-ds-secondary hover-ds-hover cursor-pointer text-sm';
export const SPLAT_PICKER_ROW_CLASS =
  'flex items-center justify-between gap-3 px-3 py-2 rounded text-ds-primary hover-ds-hover cursor-pointer text-sm';
export const SPLAT_PICKER_SIZE_CLASS = 'flex-shrink-0 text-ds-muted text-xs';
export const SPLAT_PICKER_WARNING_CLASS = 'flex-shrink-0 text-ds-warning text-xs';

/**
 * Overlay z-index for the splat picker. Matches UrlInputModal (both are
 * load-time dialogs that must sit above the loading overlay, Z_INDEX.overlay).
 * Applied inline because this project's Tailwind does not generate arbitrary
 * z-index utilities (e.g. `z-[600]`).
 */
export function getSplatPickerOverlayStyle(): CSSProperties {
  return { zIndex: Z_INDEX.modalOverlay };
}

/**
 * Panel sizing for the splat picker. maxHeight caps the list so it scrolls
 * internally instead of overflowing the viewport; maxWidth keeps it on-screen
 * on narrow viewports. Applied inline because this project's Tailwind does not
 * generate arbitrary viewport-unit utilities (e.g. `max-h-[70vh]`, `max-w-[90vw]`).
 */
export function getSplatPickerPanelStyle(): CSSProperties {
  return { maxWidth: '90vw', maxHeight: '70vh' };
}

/** Human-readable size for the splat picker (e.g. "91 MB", "4.3 GB"). */
export function formatSplatSize(bytes: number | undefined): string {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes <= 0) {
    return '';
  }
  const mb = bytes / 1_000_000;
  if (mb >= 1000) {
    return `${(mb / 1000).toFixed(1)} GB`;
  }
  if (mb >= 1) {
    return `${Math.round(mb)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

/**
 * Count-aware modal description. A lone entry means a splat that was found but
 * not auto-loaded (over the size budget), so it reads as an opt-in prompt.
 */
export function getSplatPickerDescription(count: number): string {
  return count === 1
    ? '1 splat found. Pick it to load, or keep the COLMAP scene.'
    : `${count} splats found. Pick one to load, or keep the COLMAP scene.`;
}

/**
 * Picker sort key. Unknown sizes sort last: absent, or 0 from a blocked HEAD on
 * a static host (the same values `formatSplatSize` shows without a label).
 */
function getSortableSplatSize(bytes: number | undefined): number {
  return bytes !== undefined && Number.isFinite(bytes) && bytes > 0 ? bytes : Number.POSITIVE_INFINITY;
}

const SPLAT_HINT_WARNINGS: Record<SplatDeviceHint, string> = {
  memory: "may exceed this device's memory",
  paged: 'shown in pages',
};

/**
 * Build the picker rows with a hardware-specific hint on touch devices.
 * Rows are sorted smallest first, then by path, so formats compare side by side.
 */
export function getSplatPickerItems(
  sources: readonly SplatFileSource[],
  options: { isTouchDevice: boolean }
): SplatPickerItem[] {
  // Use the shortest unique suffix so trainer/seed/time alternatives with the
  // same filename remain distinguishable without showing an entire source URL.
  const suffixCounts = new Map<string, number>();
  const parts = sources.map(source => source.path.split('/'));
  for (const path of parts) {
    for (let start = path.length - 1; start >= 0; start--) {
      const suffix = path.slice(start).join('/');
      suffixCounts.set(suffix, (suffixCounts.get(suffix) ?? 0) + 1);
    }
  }
  const names = new Map(sources.map((source, index) => {
    const path = parts[index];
    let start = path.length - 1;
    while (start > 0 && suffixCounts.get(path.slice(start).join('/')) !== 1) start--;
    return [source.path, path.slice(start).join('/')];
  }));
  const bySize = sources.toSorted((a, b) =>
    getSortableSplatSize(a.size) - getSortableSplatSize(b.size) || a.path.localeCompare(b.path));
  return bySize.map((source) => {
    const sizeLabel = formatSplatSize(source.size);
    const hint = getSplatDeviceHint(source, options);
    return {
      id: source.id,
      name: names.get(source.path) || source.path,
      sizeLabel,
      warning: hint ? SPLAT_HINT_WARNINGS[hint] : null,
    };
  });
}
