/**
 * Store Actions
 *
 * Centralized action modules for coordinated cross-store operations.
 * These actions replace direct cross-store access patterns with explicit coordination.
 *
 * Usage:
 * ```typescript
 * import { applyTransformPreset, resetSession } from './store/actions';
 *
 * // Apply transform preset
 * applyTransformPreset('centerAtOrigin');
 *
 * // Reset entire session
 * resetSession();
 * ```
 */

// Transform actions
export {
  applyTransformPreset,
  applyTransformToData,
} from './transformActions.js';

// Session actions
export {
  resetSession,
  confirmReload,
  confirmCloseScene,
  hasUnsavedReloadState,
} from './sessionActions.js';

// Deletion actions
export {
  applyDeletionsToData,
  resetDeletionsWithCleanup,
} from './deletionActions.js';
