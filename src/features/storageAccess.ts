import type { StorageAccessRequest } from '../types/manifest';
import { getHfAccountConfiguration } from './huggingface/config';
import { getGoogleDrivePickerConfig } from './googleDrive/config';

export {
  recordStorageAccessFailure,
  assertStorageReadAccess,
  getStorageAccessRequest,
  storageAccessFailure,
} from '../utils/storageAccessRuntime';

export function canRecoverStorageAccess(access: StorageAccessRequest): boolean {
  if (access.provider === 'bucket') return true;
  if (access.provider === 'hf') return getHfAccountConfiguration().status === 'ready';
  return Boolean(getGoogleDrivePickerConfig());
}
