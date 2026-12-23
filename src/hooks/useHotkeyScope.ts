import { useEffect, useSyncExternalStore } from 'react';
import { useHotkeysContext } from 'react-hotkeys-hook';
import { useUIStore } from '../store';
import { getOpenModalCount, subscribeOpenModalCount } from '../utils/modalDialog';

/**
 * Hook to manage hotkey scopes based on modal state.
 * Automatically switches between 'viewer' and 'modal' scopes and disables
 * viewer hotkeys whenever any modal dialog is open.
 *
 * Place this hook in a component that's always mounted (like AppLayout)
 * to ensure scope switching happens reliably.
 */
export function useHotkeyScope() {
  const { enableScope, disableScope } = useHotkeysContext();
  const imageDetailId = useUIStore((s) => s.imageDetailId);
  const openModalCount = useSyncExternalStore(
    subscribeOpenModalCount,
    getOpenModalCount,
    () => 0,
  );
  const isModalOpen = imageDetailId !== null || openModalCount > 0;

  useEffect(() => {
    if (openModalCount > 0) {
      disableScope('viewer');
      disableScope('modal');
    } else if (imageDetailId !== null) {
      disableScope('viewer');
      enableScope('modal');
    } else {
      disableScope('modal');
      enableScope('viewer');
    }
  }, [imageDetailId, openModalCount, enableScope, disableScope]);

  return { isModalOpen };
}
