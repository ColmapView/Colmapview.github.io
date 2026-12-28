import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PanelTabs, type PanelTabItem } from './PanelTabs';

afterEach(cleanup);

type TabId = 'display' | 'match' | 'select' | 'rig';

const TABS: readonly PanelTabItem<TabId>[] = [
  { id: 'display', label: 'Display' },
  { id: 'match', label: 'Match', activeDot: true },
  { id: 'select', label: 'Select' },
  { id: 'rig', label: 'Rig' },
];

describe('PanelTabs', () => {
  it('auto-hides tab chrome when one or fewer tabs are provided', () => {
    const { container, rerender } = render(
      <PanelTabs
        tabs={[{ id: 'display', label: 'Display' }]}
        activeTab="display"
        onChange={vi.fn()}
        ariaLabel="Camera settings"
        idPrefix="cam"
      />,
    );
    expect(container.firstChild).toBeNull();

    rerender(
      <PanelTabs
        tabs={[]}
        activeTab="display"
        onChange={vi.fn()}
        ariaLabel="Camera settings"
        idPrefix="cam"
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('exposes WAI-ARIA tablist semantics, roving tabIndex, activeDot, and click selection', () => {
    const onChange = vi.fn();
    render(
      <PanelTabs
        tabs={TABS}
        activeTab="display"
        onChange={onChange}
        ariaLabel="Camera settings"
        idPrefix="cam"
      />,
    );

    const tablist = screen.getByRole('tablist', { name: 'Camera settings' });
    expect(tablist).toBeInTheDocument();

    const displayTab = screen.getByRole('tab', { name: 'Display' });
    const matchTab = screen.getByRole('tab', { name: 'Match' });
    const selectTab = screen.getByRole('tab', { name: 'Select' });

    expect(displayTab).toHaveAttribute('aria-selected', 'true');
    expect(displayTab).toHaveAttribute('aria-controls', 'cam-tabpanel');
    expect(displayTab).toHaveAttribute('tabindex', '0');

    expect(matchTab).toHaveAttribute('aria-selected', 'false');
    expect(matchTab).toHaveAttribute('aria-controls', 'cam-tabpanel');
    expect(matchTab).toHaveAttribute('tabindex', '-1');
    expect(matchTab.querySelector('.panel-tab-dot')).not.toBeNull();
    expect(displayTab.querySelector('.panel-tab-dot')).toBeNull();

    fireEvent.click(displayTab);
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(selectTab);
    expect(onChange).toHaveBeenCalledExactlyOnceWith('select');
  });

  it('navigates with ArrowRight, ArrowLeft, Home, and End while skipping disabled tabs', () => {
    const onChange = vi.fn();
    const tabsWithDisabled: readonly PanelTabItem<TabId>[] = [
      { id: 'display', label: 'Display' },
      { id: 'match', label: 'Match', disabled: true, title: 'Disabled in image plane mode' },
      { id: 'select', label: 'Select' },
      { id: 'rig', label: 'Rig' },
    ];

    function ControlledTabs() {
      const [active, setActive] = useState<TabId>('display');
      return (
        <PanelTabs
          tabs={tabsWithDisabled}
          activeTab={active}
          onChange={(next) => {
            onChange(next);
            setActive(next);
          }}
          ariaLabel="Camera settings"
          idPrefix="cam"
        />
      );
    }

    render(<ControlledTabs />);

    const displayTab = screen.getByRole('tab', { name: 'Display' });
    const matchTab = screen.getByRole('tab', { name: 'Match' });
    const selectTab = screen.getByRole('tab', { name: 'Select' });
    const rigTab = screen.getByRole('tab', { name: 'Rig' });

    expect(matchTab).toBeDisabled();
    expect(matchTab).toHaveAttribute('title', 'Disabled in image plane mode');
    fireEvent.click(matchTab);
    expect(onChange).not.toHaveBeenCalled();

    // ArrowRight from Display skips disabled Match and selects Select.
    fireEvent.keyDown(displayTab, { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith('select');
    expect(selectTab).toHaveFocus();
    expect(selectTab).toHaveAttribute('tabindex', '0');
    expect(displayTab).toHaveAttribute('tabindex', '-1');

    // ArrowLeft from Select skips disabled Match and wraps back to Display.
    fireEvent.keyDown(selectTab, { key: 'ArrowLeft' });
    expect(onChange).toHaveBeenLastCalledWith('display');
    expect(displayTab).toHaveFocus();

    // ArrowLeft from Display wraps to last enabled tab (Rig).
    fireEvent.keyDown(displayTab, { key: 'ArrowLeft' });
    expect(onChange).toHaveBeenLastCalledWith('rig');
    expect(rigTab).toHaveFocus();

    // Home focuses first enabled tab (Display), End focuses last enabled tab (Rig).
    fireEvent.keyDown(rigTab, { key: 'Home' });
    expect(onChange).toHaveBeenLastCalledWith('display');
    expect(displayTab).toHaveFocus();

    fireEvent.keyDown(displayTab, { key: 'End' });
    expect(onChange).toHaveBeenLastCalledWith('rig');
    expect(rigTab).toHaveFocus();
  });

  it('invokes onActiveClick without onChange when re-clicking an already-active tab', () => {
    const onChange = vi.fn();
    const onActiveDisplay = vi.fn();
    const onActiveSelect = vi.fn();
    render(
      <PanelTabs
        tabs={[
          { id: 'display', label: 'Display', onActiveClick: onActiveDisplay },
          { id: 'select', label: 'Select', onActiveClick: onActiveSelect },
        ]}
        activeTab="display"
        onChange={onChange}
        ariaLabel="Camera settings"
        idPrefix="cam"
      />,
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Display' }));
    expect(onActiveDisplay).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('tab', { name: 'Select' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith('select');
    expect(onActiveSelect).not.toHaveBeenCalled();
  });

  it('keeps the first enabled tab keyboard-reachable if activeTab points to a disabled tab', () => {
    render(
      <PanelTabs
        tabs={[
          { id: 'display', label: 'Display' },
          { id: 'match', label: 'Match', disabled: true },
        ]}
        activeTab="match"
        onChange={vi.fn()}
        ariaLabel="Camera settings"
        idPrefix="cam"
      />,
    );

    expect(screen.getByRole('tab', { name: 'Display' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tab', { name: 'Match' })).toHaveAttribute('tabindex', '-1');
  });
});
