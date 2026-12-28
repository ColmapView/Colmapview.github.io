import { useRef, type KeyboardEvent } from 'react';

export interface PanelTabItem<T extends string = string> {
  id: T;
  label: string;
  disabled?: boolean;
  activeDot?: boolean;
  title?: string;
  onActiveClick?: () => void;
}

export interface PanelTabsProps<T extends string = string> {
  tabs: readonly PanelTabItem<T>[];
  activeTab: T;
  onChange: (tab: T) => void;
  ariaLabel: string;
  idPrefix: string;
}

function findEnabledIndex<T extends string>(
  tabs: readonly PanelTabItem<T>[],
  startIndex: number,
  step: 1 | -1,
): number {
  const count = tabs.length;
  for (let offset = 1; offset <= count; offset++) {
    const candidate = (startIndex + step * offset + count) % count;
    if (!tabs[candidate]?.disabled) return candidate;
  }
  return -1;
}

function findFirstEnabledIndex<T extends string>(tabs: readonly PanelTabItem<T>[]): number {
  return tabs.findIndex((tab) => !tab.disabled);
}

function findLastEnabledIndex<T extends string>(tabs: readonly PanelTabItem<T>[]): number {
  for (let i = tabs.length - 1; i >= 0; i--) {
    if (!tabs[i]?.disabled) return i;
  }
  return -1;
}

/**
 * Horizontal button-like tablist for consolidated viewer hover panels.
 * Auto-hides tab chrome when only one tab is available.
 */
export function PanelTabs<T extends string = string>({
  tabs,
  activeTab,
  onChange,
  ariaLabel,
  idPrefix,
}: PanelTabsProps<T>) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  if (tabs.length <= 1) return null;

  const hasActiveEnabledTab = tabs.some((tab) => tab.id === activeTab && !tab.disabled);
  const firstEnabledIndex = findFirstEnabledIndex(tabs);

  const activateIndex = (nextIndex: number) => {
    if (nextIndex < 0) return;
    const nextTab = tabs[nextIndex];
    if (!nextTab || nextTab.disabled) return;
    if (nextTab.id !== activeTab) {
      onChange(nextTab.id);
    }
    tabRefs.current[nextIndex]?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    switch (event.key) {
      case 'ArrowRight':
        event.preventDefault();
        activateIndex(findEnabledIndex(tabs, index, 1));
        break;
      case 'ArrowLeft':
        event.preventDefault();
        activateIndex(findEnabledIndex(tabs, index, -1));
        break;
      case 'Home':
        event.preventDefault();
        activateIndex(findFirstEnabledIndex(tabs));
        break;
      case 'End':
        event.preventDefault();
        activateIndex(findLastEnabledIndex(tabs));
        break;
    }
  };

  return (
    <div role="tablist" aria-label={ariaLabel} className="panel-tabs">
      {tabs.map((tab, index) => {
        const isSelected = tab.id === activeTab && !tab.disabled;
        const isTabbable = isSelected || (!hasActiveEnabledTab && index === firstEnabledIndex);

        return (
          <button
            key={tab.id}
            ref={(el) => { tabRefs.current[index] = el; }}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${tab.id}`}
            aria-selected={isSelected}
            aria-controls={`${idPrefix}-tabpanel`}
            tabIndex={isTabbable ? 0 : -1}
            disabled={tab.disabled}
            title={tab.title}
            className={isSelected ? 'panel-tab panel-tab-active' : 'panel-tab'}
            onClick={() => {
              if (tab.disabled) return;
              if (tab.id !== activeTab) {
                onChange(tab.id);
              } else {
                tab.onActiveClick?.();
              }
            }}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            <span className="truncate">{tab.label}</span>
            {tab.activeDot && <span aria-hidden="true" className="panel-tab-dot" />}
          </button>
        );
      })}
    </div>
  );
}
