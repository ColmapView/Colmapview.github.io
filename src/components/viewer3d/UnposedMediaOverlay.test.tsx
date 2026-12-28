import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { MediaLayer } from '../../store/core/sceneLayers';
import { assertVfsPath } from '../../vfs/paths';
import { UnposedMediaOverlay } from './UnposedMediaOverlay';

afterEach(cleanup);

function makeMediaLayer(photoCount = 2): MediaLayer {
  const entries = new Map();
  const order = [];
  for (let i = 0; i < photoCount; i++) {
    const path = assertVfsPath(`photos/img_${i}.jpg`);
    order.push(path);
    entries.set(path, {
      path,
      registeredName: `photos/img_${i}.jpg`,
      orientation: 1,
      sourceKind: 'photo',
      registrationStatus: 'unposed',
    });
  }
  return { entries, order, hasMasks: false, pendingVideos: [] };
}

describe('UnposedMediaOverlay', () => {
  it('can be dismissed and reappears when new media arrives', () => {
    const layerA = makeMediaLayer(2);
    const { rerender } = render(
      <UnposedMediaOverlay mediaLayer={layerA} hasSparseScene={false} hasSplat={false} touchMode />,
    );

    const overlay = screen.getByTestId('unposed-media-overlay');
    expect(overlay.className).toContain('unposed-media-overlay-touch');
    expect(screen.queryByTestId('unposed-pipeline-steps')).toBeNull();
    expect(screen.getByTestId('unposed-one-click-3dgs-btn')).toBeInTheDocument();
    expect(screen.getByTestId('unposed-reconstruct-btn')).toHaveTextContent('Reconstruct poses');

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss reconstruction prompt' }));
    expect(screen.queryByTestId('unposed-media-overlay')).toBeNull();

    rerender(
      <UnposedMediaOverlay mediaLayer={makeMediaLayer(3)} hasSparseScene={false} hasSplat={false} touchMode />,
    );
    expect(screen.getByTestId('unposed-media-overlay')).toBeInTheDocument();
  });
});
