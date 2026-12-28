import { useDrivePublicationStatus } from '../../store';
import { assertPublicationInputCurrent, captureCurrentView, capturePublicationInput, getHubSource } from '../shared/publicationSnapshot';
import { googleDriveAuth } from '../googleDrive/auth';
import { createDriveUploadClient } from '../shared/googleDriveUpload';
import { createDrivePublicationController, isDrivePublishing, type PrepareArchive } from '../googleDrive/publishDataset';
import { retainSceneFile } from '../../archive/sceneFiles';
import { prepareDriveArchive } from '../googleDrive/prepareArchive';
import { ARCHIVE_SIZE_LIMIT } from '../../archive/zipValidation';
import type { PublicationImageFormat } from '../shared/types';
import { hubPublications } from '../colmapviewHub/publication';
import { bindHubPublication, onPublicationSourceChange } from '../colmapviewHub/bindHubPublication';

export const drivePublication = createDrivePublicationController(createDriveUploadClient({
  getAccessToken: googleDriveAuth.getAccessToken, expireSession: googleDriveAuth.expire,
}));
drivePublication.subscribe(() => useDrivePublicationStatus.setState({ active: drivePublication.getSnapshot().phase !== 'idle' }));
bindHubPublication(drivePublication, hubPublications.googleDrive, current => ({
  uploading: isDrivePublishing(current.phase),
  completed: current.phase === 'completed' && current.receipt ? { viewerUrl: current.receipt.viewerUrl, assets: current.receipt.assets } : undefined,
}));
onPublicationSourceChange(change => drivePublication.invalidate(change));

export function publishCurrentDatasetToDrive(name: string, shared: boolean, imageFormat: PublicationImageFormat = 'original', preview: File | null = null): Promise<void> {
  const input = capturePublicationInput();
  const assertCurrent = () => assertPublicationInputCurrent(input);
  const prepare: PrepareArchive = (signal, progress) => {
    // Drive can retry preparation itself, even if the active tile changed between attempts.
    const file = input.dataset.loadedFiles?.splatFile;
    if (file) prepare.release ??= retainSceneFile(file);
    return prepareDriveArchive(input, signal, progress, assertCurrent, ARCHIVE_SIZE_LIMIT, imageFormat);
  };
  // The controller checks the name; the card title is the name without the ".zip" it appends.
  return hubPublications.googleDrive.prepare({ title: name.trim().replace(/\.zip$/i, '') || 'Dataset' },
    { access: shared ? 'public' : 'private', preview, capture: captureCurrentView, source: getHubSource() },
    () => drivePublication.publish(name, shared, prepare, assertCurrent));
}
