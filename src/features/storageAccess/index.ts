import type { StorageAccessRequest } from '../../types/manifest';
import { getHfAccountConfiguration } from '../shared/huggingfaceConfig';
import { getGoogleDrivePickerConfig } from '../shared/googleDriveConfig';

export {
  recordStorageAccessFailure,
  assertStorageReadAccess,
  getStorageAccessRequest,
  storageAccessFailure,
} from '../../utils/storageAccessRuntime';

export function canRecoverStorageAccess(access: StorageAccessRequest): boolean {
  if (access.provider === 'bucket') return true;
  if (access.provider === 'hf') return getHfAccountConfiguration().status === 'ready';
  return Boolean(getGoogleDrivePickerConfig());
}
