import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatasetAccountButtons } from './DatasetAccountButtons';
import { googleDriveAuth, loadGoogleOAuthSdk, type GoogleOAuthSdk, type GoogleTokenResponse } from '../../features/googleDrive/auth';
import { chooseGoogleDriveArchive, getGoogleDrivePickerConfig } from '../../features/googleDrive/picker';
import { hfAuth } from '../../features/huggingface/auth';
import { isGoogleDriveEnabled, resolveGoogleDriveHostingConfig } from '../../features/googleDrive/config';
import { offerStartupLinkRetry } from '../../features/startup/startupRetry';
import { useReconstructionStore } from '../../store';
import { useGoogleDrivePublishStoreFacade } from '../modals/useGoogleDrivePublishStoreFacade';

vi.mock('../../features/googleDrive/publicationRuntime', () => {
  const state = { phase: 'idle', message: '', filesDone: 0, filesTotal: 0, bytesDone: 0 };
  return { publishCurrentDatasetToDrive: vi.fn(), drivePublication: {
    getSnapshot: () => state, subscribe: () => () => {},
  } };
});

vi.mock('../../features/googleDrive/config', async importOriginal => ({
  ...await importOriginal<typeof import('../../features/googleDrive/config')>(),
  isGoogleDriveEnabled: vi.fn(() => false),
}));

vi.mock('../../features/googleDrive/auth', async importOriginal => ({
  ...await importOriginal<typeof import('../../features/googleDrive/auth')>(),
  loadGoogleOAuthSdk: vi.fn(),
}));
vi.mock('../../features/googleDrive/picker', () => ({
  getGoogleDrivePickerConfig: vi.fn(),
  chooseGoogleDriveArchive: vi.fn(),
}));

const pickerConfig = {
  clientId: '123-test.apps.googleusercontent.com',
  apiKey: 'test-key',
  appId: '123',
};
const selectedArchive = {
  fileId: 'chosen-zip',
  name: 'dataset.zip',
  resourceKey: 'shared-key',
  url: 'https://drive.google.com/file/d/chosen-zip/view?resourcekey=shared-key',
};

function createGoogleSdk() {
  let callback: ((response: GoogleTokenResponse) => void) | undefined;
  const requestAccessToken = vi.fn();
  const sdk: GoogleOAuthSdk = {
    initTokenClient: vi.fn(config => {
      callback = config.callback;
      return { requestAccessToken };
    }),
  };
  return {
    sdk,
    requestAccessToken,
    authorize: (scope = 'https://www.googleapis.com/auth/drive.file') => act(() => callback?.({
      access_token: 'test-token',
      expires_in: 3600,
      token_type: 'Bearer',
      scope,
    })),
  };
}

function configureDrive(connected = false) {
  vi.mocked(isGoogleDriveEnabled).mockReturnValue(true);
  vi.stubEnv('VITE_GOOGLE_DRIVE_CLIENT_ID', pickerConfig.clientId);
  vi.stubEnv('VITE_GOOGLE_DRIVE_API_KEY', pickerConfig.apiKey);
  vi.stubEnv('VITE_GOOGLE_DRIVE_APP_ID', pickerConfig.appId);
  vi.mocked(getGoogleDrivePickerConfig).mockReturnValue(pickerConfig);
  const oauth = createGoogleSdk();
  vi.mocked(loadGoogleOAuthSdk).mockResolvedValue(oauth.sdk);
  if (connected) {
    googleDriveAuth.connect(pickerConfig.clientId, oauth.sdk);
    oauth.authorize();
  }
  return oauth;
}

function createProps() {
  return { onOpenUrlModal: vi.fn(), onLoadRemoteDataset: vi.fn() };
}

beforeEach(() => {
  vi.stubEnv('VITE_HF_PUBLISH_ENABLED', 'false');
  vi.stubEnv('VITE_HF_AUTH_ENABLED', 'false');
  vi.stubEnv('VITE_GOOGLE_DRIVE_ENABLED', 'true');
  vi.stubEnv('VITE_GOOGLE_DRIVE_ALLOWED_ORIGIN', '');
  vi.mocked(loadGoogleOAuthSdk).mockReset();
  vi.mocked(chooseGoogleDriveArchive).mockReset();
  vi.mocked(getGoogleDrivePickerConfig).mockReturnValue(null);
  vi.mocked(isGoogleDriveEnabled).mockReturnValue(false);
});
afterEach(() => {
  cleanup();
  document.querySelector('[data-testid="mock-google-picker"]')?.remove();
  googleDriveAuth.disconnect(); hfAuth.disconnect();
  useReconstructionStore.getState().setUrlError(null);
  vi.unstubAllEnvs(); vi.restoreAllMocks();
});

describe('Dataset provider account icons', () => {
  it('adds the Drive menu without opening Picker or starting a dataset load', async () => {
    const oauth = configureDrive();
    const props = createProps();
    render(<DatasetAccountButtons {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Google Drive account' }));
    const add = screen.getByRole('button', { name: 'Add to Google Drive' });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    expect(oauth.sdk.initTokenClient).toHaveBeenCalledWith(expect.objectContaining({
      scope: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.install',
    }));
    oauth.authorize('https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.install');
    expect(screen.getByText(/ColmapView was added to Google Drive/)).toBeVisible();
    expect(chooseGoogleDriveArchive).not.toHaveBeenCalled();
    expect(props.onLoadRemoteDataset).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Choose file from Drive' })).toBeEnabled();
  });
  it('shares sign-in and disconnect with publishing instead of opening a second session', async () => {
    const oauth = configureDrive();
    vi.mocked(chooseGoogleDriveArchive).mockResolvedValue(null);
    render(<DatasetAccountButtons {...createProps()} />);
    const { result } = renderHook(useGoogleDrivePublishStoreFacade);
    const account = screen.getByRole('button', { name: 'Google Drive account' });
    fireEvent.click(account);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
    oauth.authorize();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Disconnect' })).toBeVisible());
    expect(result.current.auth.status).toBe('connected');
    expect(result.current.googleDriveAuth.getAccessToken()).toBe('test-token');
    expect(account).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(result.current.auth.status).toBe('disconnected');
    expect(result.current.googleDriveAuth.getAccessToken()).toBeNull();
    expect(account).toHaveAttribute('aria-pressed', 'false');
  });
  it('keeps the icon-only Google Drive button accessible and explains it on hover', () => {
    configureDrive();
    render(<DatasetAccountButtons {...createProps()} />);
    const driveAccount = screen.getByRole('button', { name: 'Google Drive account' });
    expect(driveAccount.textContent).toBe('');
    expect(driveAccount).toHaveAttribute('data-tooltip', 'Choose archive from Google Drive');
  });
  it('keeps public URL loading available when private file selection is unavailable', () => {
    vi.mocked(isGoogleDriveEnabled).mockReturnValue(true);
    vi.stubEnv('VITE_GOOGLE_DRIVE_API_KEY', pickerConfig.apiKey);
    const props = createProps();
    render(<DatasetAccountButtons {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Google Drive account' }));
    expect(screen.getByText('Load a public dataset by URL.')).toBeVisible();
    expect(screen.getByText(/Private file selection is unavailable/)).toBeVisible();
    expect(screen.queryByText(/setup is incomplete/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign in with Google' })).not.toBeInTheDocument();
    expect(loadGoogleOAuthSdk).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Load URL' }));
    expect(props.onOpenUrlModal).toHaveBeenCalledOnce();
    expect(props.onLoadRemoteDataset).not.toHaveBeenCalled();
    expect(chooseGoogleDriveArchive).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([false, true])('offers no Drive URL loading without an API key, whatever the reader session (connected=%s)', connected => {
    // Only the picker, which needs the API key, signs a reader in: connected=true stands in for a session that cannot arise.
    configureDrive(connected);
    vi.stubEnv('VITE_GOOGLE_DRIVE_API_KEY', '');
    vi.stubEnv('VITE_GOOGLE_DRIVE_APP_ID', '');
    vi.mocked(getGoogleDrivePickerConfig).mockReturnValue(null);
    render(<DatasetAccountButtons {...createProps()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Google Drive account' }));
    expect(screen.getByText('Google Drive loading is unavailable in this viewer.')).toBeVisible();
    expect(screen.getByText('Private file selection is unavailable.')).toBeVisible();
    expect(screen.queryByText(/public dataset|previously authorized/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load URL' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign in with Google' })).not.toBeInTheDocument();
    expect(loadGoogleOAuthSdk).not.toHaveBeenCalled();
    expect(chooseGoogleDriveArchive).not.toHaveBeenCalled();
  });

  it.each([
    { host: 'GitHub Pages', origin: 'https://colmapview.github.io', flag: 'true' },
    { host: 'Cloudflare preview', origin: 'https://preview.colmapview.pages.dev', flag: 'true' },
    { host: 'disabled custom host', origin: 'https://colmapview.opsiclear.com', flag: 'false' },
  ])('offers a Drive link on $host and leaves Hugging Face available', ({ origin, flag }) => {
    vi.mocked(isGoogleDriveEnabled).mockReturnValue(resolveGoogleDriveHostingConfig({ origin, development: false,
      env: { VITE_GOOGLE_DRIVE_ENABLED: flag, VITE_GOOGLE_DRIVE_ALLOWED_ORIGIN: 'https://colmapview.opsiclear.com',
        VITE_GOOGLE_DRIVE_CLIENT_ID: pickerConfig.clientId, VITE_GOOGLE_DRIVE_API_KEY: pickerConfig.apiKey },
    }).enabled);
    vi.mocked(getGoogleDrivePickerConfig).mockReturnValue(pickerConfig);
    const props = createProps();
    render(<DatasetAccountButtons {...props} />);
    const driveLink = screen.getByRole('link', { name: 'Use Google Drive' });
    expect(driveLink).toHaveAttribute('href', 'https://colmapview.opsiclear.com');
    expect(driveLink).toHaveAttribute('target', '_blank');
    expect(driveLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(driveLink.textContent).toBe('');
    expect(screen.queryByRole('button', { name: 'Google Drive account' })).not.toBeInTheDocument();
    expect(screen.queryByText(/setup|configuration/i)).not.toBeInTheDocument();
    expect(loadGoogleOAuthSdk).not.toHaveBeenCalled();
    expect(chooseGoogleDriveArchive).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Hugging Face account' }));
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Hugging Face');
    fireEvent.click(screen.getByRole('button', { name: 'Load URL' }));
    expect(props.onOpenUrlModal).toHaveBeenCalledOnce();
  });

  it('does not authorize or open the picker merely by opening the account dialog', async () => {
    const oauth = configureDrive();
    const connect = vi.spyOn(googleDriveAuth, 'connect');
    render(<DatasetAccountButtons {...createProps()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Google Drive account' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeEnabled());
    expect(connect).not.toHaveBeenCalled();
    expect(oauth.requestAccessToken).not.toHaveBeenCalled();
    expect(chooseGoogleDriveArchive).not.toHaveBeenCalled();
    expect(screen.getByText(/Sign in to choose a ZIP or TAR file from Google Drive/)).toBeVisible();
    expect(screen.getByText(/Only files you choose, open from Drive or create here are accessible/)).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Privacy' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Terms' })).not.toBeInTheDocument();
  });

  it.each([
    selectedArchive,
    {
      fileId: '1DpE-bfPPIVp7TwZeMyhmisfEwCrJ0QDd',
      name: 'dataset.tar',
      url: 'https://drive.google.com/file/d/1DpE-bfPPIVp7TwZeMyhmisfEwCrJ0QDd/view',
    },
  ])('signs in explicitly and automatically loads the selected $name URL', async selection => {
    const oauth = configureDrive();
    vi.mocked(chooseGoogleDriveArchive).mockResolvedValue(selection);
    const props = createProps();
    render(<DatasetAccountButtons {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Google Drive account' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
    expect(oauth.requestAccessToken).toHaveBeenCalledOnce();
    expect(screen.getByRole('status')).toHaveTextContent('Waiting for sign-in');
    expect(chooseGoogleDriveArchive).not.toHaveBeenCalled();
    oauth.authorize();
    await waitFor(() => expect(props.onLoadRemoteDataset).toHaveBeenCalledExactlyOnceWith(selection.url));
    expect(chooseGoogleDriveArchive).toHaveBeenCalledOnce();
    expect(props.onOpenUrlModal).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('uses the existing connection to choose another archive without signing in again', async () => {
    const oauth = configureDrive(true);
    vi.mocked(chooseGoogleDriveArchive).mockResolvedValue(selectedArchive);
    const props = createProps();
    render(<DatasetAccountButtons {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Google Drive account' }));
    fireEvent.click(screen.getByRole('button', { name: 'Choose file from Drive' }));
    await waitFor(() => expect(props.onLoadRemoteDataset).toHaveBeenCalledExactlyOnceWith(selectedArchive.url));
    expect(oauth.requestAccessToken).toHaveBeenCalledOnce();
  });

  it('keeps public URL loading independent of Google authorization when configured', async () => {
    const oauth = configureDrive();
    const props = createProps();
    render(<DatasetAccountButtons {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Google Drive account' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Load URL' }));
    expect(props.onOpenUrlModal).toHaveBeenCalledOnce();
    expect(oauth.requestAccessToken).not.toHaveBeenCalled();
    expect(chooseGoogleDriveArchive).not.toHaveBeenCalled();
  });

  it('cancels a pending sign-in without opening the picker on a late authorization callback', async () => {
    const oauth = configureDrive();
    const props = createProps();
    render(<DatasetAccountButtons {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Google Drive account' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel sign-in' }));
    oauth.authorize();
    expect(googleDriveAuth.getSnapshot().status).toBe('disconnected');
    expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeEnabled();
    expect(chooseGoogleDriveArchive).not.toHaveBeenCalled();
    expect(props.onLoadRemoteDataset).not.toHaveBeenCalled();
  });

  it('offers an explicit sign-in retry after a timeout and opens the picker only after authorization', async () => {
    const oauth = configureDrive();
    vi.mocked(chooseGoogleDriveArchive).mockResolvedValue(selectedArchive);
    const props = createProps();
    render(<DatasetAccountButtons {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Google Drive account' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeEnabled());
    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
      expect(screen.getByRole('button', { name: 'Sign in with Google' })).toHaveTextContent('Signing in…');
      act(() => vi.advanceTimersByTime(180000));
      expect(screen.getByRole('alert')).toHaveTextContent('Google sign-in timed out. Sign in again to continue.');
      expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeEnabled();
      expect(screen.queryByRole('button', { name: 'Choose file from Drive' })).not.toBeInTheDocument();
      expect(chooseGoogleDriveArchive).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      oauth.authorize();
      await act(async () => Promise.resolve());
      expect(chooseGoogleDriveArchive).toHaveBeenCalledOnce();
      expect(props.onLoadRemoteDataset).toHaveBeenCalledExactlyOnceWith(selectedArchive.url);
    } finally { vi.useRealTimers(); }
  });

  it('keeps a pending Google sign-in on Load URL and still opens the picker when it completes', async () => {
    const oauth = configureDrive();
    vi.mocked(chooseGoogleDriveArchive).mockResolvedValue(selectedArchive);
    const props = createProps();
    render(<DatasetAccountButtons {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Google Drive account' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
    expect(screen.getByRole('status')).toHaveTextContent('Waiting for sign-in');
    expect(screen.getByRole('button', { name: 'Load URL' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Load URL' }));
    expect(googleDriveAuth.getSnapshot().status).toBe('connecting');
    expect(props.onOpenUrlModal).not.toHaveBeenCalled();
    oauth.authorize();
    await waitFor(() => expect(props.onLoadRemoteDataset).toHaveBeenCalledExactlyOnceWith(selectedArchive.url));
  });

  it('returns to the account dialog after picker cancellation without loading anything', async () => {
    configureDrive(true);
    let finish: ((value: null) => void) | undefined;
    let pickerButton: HTMLButtonElement | undefined;
    vi.mocked(chooseGoogleDriveArchive).mockImplementation(options => {
      options?.onOpen?.();
      pickerButton = document.createElement('button');
      pickerButton.dataset.testid = 'mock-google-picker';
      document.body.append(pickerButton);
      pickerButton.focus();
      return new Promise(resolve => { finish = resolve; });
    });
    const props = createProps();
    render(<DatasetAccountButtons {...props} />);
    const driveAccount = screen.getByRole('button', { name: 'Google Drive account' });
    driveAccount.focus();
    fireEvent.click(driveAccount);
    fireEvent.click(screen.getByRole('button', { name: 'Choose file from Drive' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await act(async () => Promise.resolve());
    expect(pickerButton).toHaveFocus();
    pickerButton?.remove();
    await act(async () => finish?.(null));
    expect(screen.getByRole('dialog')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Choose file from Drive' })).toBeEnabled();
    expect(props.onLoadRemoteDataset).not.toHaveBeenCalled();
    expect(props.onOpenUrlModal).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows picker loading and aborts selection without accepting a late result', async () => {
    configureDrive(true);
    let signal: AbortSignal | undefined;
    let finish: ((value: typeof selectedArchive) => void) | undefined;
    vi.mocked(chooseGoogleDriveArchive).mockImplementation(options => {
      signal = options?.signal;
      return new Promise(resolve => { finish = resolve; });
    });
    const props = createProps();
    render(<DatasetAccountButtons {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Google Drive account' }));
    fireEvent.click(screen.getByRole('button', { name: 'Choose file from Drive' }));
    expect(screen.getByRole('status')).toHaveTextContent('Opening Drive picker');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel selection' }));
    expect(signal?.aborted).toBe(true);
    await act(async () => finish?.(selectedArchive));
    expect(screen.getByRole('button', { name: 'Choose file from Drive' })).toBeEnabled();
    expect(props.onLoadRemoteDataset).not.toHaveBeenCalled();
  });

  it('shows picker errors and allows retrying the selection', async () => {
    configureDrive(true);
    vi.mocked(chooseGoogleDriveArchive).mockRejectedValueOnce(new Error('Choose a ZIP or TAR archive from Google Drive.'))
      .mockResolvedValueOnce(selectedArchive);
    const props = createProps();
    render(<DatasetAccountButtons {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Google Drive account' }));
    fireEvent.click(screen.getByRole('button', { name: 'Choose file from Drive' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a ZIP or TAR archive from Google Drive.');
    expect(props.onLoadRemoteDataset).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Choose file from Drive' }));
    await waitFor(() => expect(props.onLoadRemoteDataset).toHaveBeenCalledExactlyOnceWith(selectedArchive.url));
  });

  it('keeps cancellation available outside a picker that opened but never rendered', async () => {
    configureDrive(true);
    let signal: AbortSignal | undefined;
    let finish: ((value: typeof selectedArchive) => void) | undefined;
    vi.mocked(chooseGoogleDriveArchive).mockImplementation(options => {
      signal = options?.signal;
      options?.onOpen?.();
      return new Promise(resolve => { finish = resolve; });
    });
    const props = createProps();
    render(<DatasetAccountButtons {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Google Drive account' }));
    fireEvent.click(screen.getByRole('button', { name: 'Choose file from Drive' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel Drive file selection' }));
    expect(signal?.aborted).toBe(true);
    await act(async () => finish?.(selectedArchive));
    expect(props.onLoadRemoteDataset).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Choose file from Drive' })).toBeEnabled();
    expect(googleDriveAuth.getSnapshot().status).toBe('connected');
  });

  it('opens the existing Hugging Face account controls and URL action', () => {
    const props = createProps();
    render(<DatasetAccountButtons {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Hugging Face account' }));
    expect(screen.getByText(/Hugging Face sign-in is unavailable/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Sign in with Google' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Load URL' }));
    expect(props.onOpenUrlModal).toHaveBeenCalledOnce();
    expect(props.onLoadRemoteDataset).not.toHaveBeenCalled();
    expect(loadGoogleOAuthSdk).not.toHaveBeenCalled();
  });

  it('keeps configured Hugging Face sign-in separate from the Drive picker', () => {
    vi.stubEnv('VITE_HF_AUTH_ENABLED', 'true');
    vi.stubEnv('VITE_HF_OAUTH_CLIENT_ID', 'hf-test-client');
    vi.stubEnv('VITE_HF_OAUTH_REDIRECT_URI', `${window.location.origin}/hf-callback.html`);
    const connect = vi.spyOn(hfAuth, 'connect').mockResolvedValue(undefined);
    render(<DatasetAccountButtons {...createProps()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Hugging Face account' }));
    expect(screen.getByText('Allows reading private datasets and gated datasets you can access.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Hugging Face' }));
    expect(connect).toHaveBeenCalledExactlyOnceWith({
      clientId: 'hf-test-client', redirectUri: `${window.location.origin}/hf-callback.html`, readOnly: true,
    });
    expect(loadGoogleOAuthSdk).not.toHaveBeenCalled();
    expect(chooseGoogleDriveArchive).not.toHaveBeenCalled();
  });

  it('keeps connected Hugging Face identity, disconnect, and URL controls', () => {
    vi.spyOn(hfAuth, 'getSnapshot').mockReturnValue({
      status: 'connected', identity: { username: 'test-user' }, error: null,
    });
    const disconnect = vi.spyOn(hfAuth, 'disconnect');
    const props = createProps();
    render(<DatasetAccountButtons {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Hugging Face account' }));
    expect(screen.getByRole('status')).toHaveTextContent('Connected as test-user');
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(disconnect).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Load URL' }));
    expect(props.onOpenUrlModal).toHaveBeenCalledOnce();
    expect(chooseGoogleDriveArchive).not.toHaveBeenCalled();
  });

  it('retries a failed shared link from the dialog once signed in to Hugging Face', () => {
    vi.spyOn(hfAuth, 'getSnapshot').mockReturnValue({ status: 'connected', identity: { username: 'test-user' }, error: null });
    useReconstructionStore.getState().setUrlError({ type: 'unknown', message: 'Hugging Face dataset not found, or it is private.' });
    const retry = vi.fn(async () => {});
    offerStartupLinkRetry(retry);
    const props = createProps();
    render(<DatasetAccountButtons {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Hugging Face account' }));
    fireEvent.click(screen.getByRole('button', { name: 'Retry shared link' }));
    expect(retry).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(props.onOpenUrlModal).not.toHaveBeenCalled();
  });

  it('offers no retry before sign-in or without a failed shared link', () => {
    useReconstructionStore.getState().setUrlError({ type: 'unknown', message: 'Hugging Face dataset not found, or it is private.' });
    offerStartupLinkRetry(vi.fn(async () => {}));
    render(<DatasetAccountButtons {...createProps()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Hugging Face account' }));
    expect(screen.queryByRole('button', { name: 'Retry shared link' })).not.toBeInTheDocument();
    cleanup();
    useReconstructionStore.getState().setUrlError(null);
    vi.spyOn(hfAuth, 'getSnapshot').mockReturnValue({ status: 'connected', identity: { username: 'test-user' }, error: null });
    render(<DatasetAccountButtons {...createProps()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Hugging Face account' }));
    expect(screen.queryByRole('button', { name: 'Retry shared link' })).not.toBeInTheDocument();
  });

  it('keeps a pending Hugging Face sign-in instead of letting Load URL cancel it', () => {
    vi.stubEnv('VITE_HF_AUTH_ENABLED', 'true');
    vi.stubEnv('VITE_HF_OAUTH_CLIENT_ID', 'hf-test-client');
    vi.stubEnv('VITE_HF_OAUTH_REDIRECT_URI', `${window.location.origin}/hf-callback.html`);
    const popup = { location: { href: '' }, closed: false, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    const props = createProps();
    render(<DatasetAccountButtons {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Hugging Face account' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Hugging Face' }));
    expect(screen.getByRole('status')).toHaveTextContent('Waiting for sign-in');
    expect(screen.getByRole('button', { name: 'Load URL' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Load URL' }));
    expect(hfAuth.getSnapshot().status).toBe('connecting');
    expect(popup.close).not.toHaveBeenCalled();
    expect(props.onOpenUrlModal).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Hugging Face');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel sign-in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Load URL' }));
    expect(props.onOpenUrlModal).toHaveBeenCalledOnce();
  });

  it('abandons a pending Hugging Face sign-in, and only that one, when the dialog closes', () => {
    vi.stubEnv('VITE_HF_AUTH_ENABLED', 'true');
    vi.stubEnv('VITE_HF_OAUTH_CLIENT_ID', 'hf-test-client');
    vi.stubEnv('VITE_HF_OAUTH_REDIRECT_URI', `${window.location.origin}/hf-callback.html`);
    const popup = { location: { href: '' }, closed: false, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    const googleDisconnect = vi.spyOn(googleDriveAuth, 'disconnect');
    render(<DatasetAccountButtons {...createProps()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Hugging Face account' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Hugging Face' }));
    expect(hfAuth.getSnapshot().status).toBe('connecting');
    fireEvent.click(screen.getByRole('button', { name: 'Close account dialog' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(hfAuth.getSnapshot()).toEqual({ status: 'disconnected', identity: null, error: null });
    expect(googleDisconnect).not.toHaveBeenCalled();
  });

  it('abandons a pending Google sign-in, and only that one, when the dialog closes', async () => {
    const oauth = configureDrive();
    const hfDisconnect = vi.spyOn(hfAuth, 'disconnect');
    const props = createProps();
    render(<DatasetAccountButtons {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Google Drive account' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
    expect(googleDriveAuth.getSnapshot().status).toBe('connecting');
    fireEvent.click(screen.getByRole('button', { name: 'Close account dialog' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(googleDriveAuth.getSnapshot()).toEqual({ status: 'disconnected', error: null });
    expect(hfDisconnect).not.toHaveBeenCalled();
    oauth.authorize();
    expect(googleDriveAuth.getSnapshot().status).toBe('disconnected');
    expect(chooseGoogleDriveArchive).not.toHaveBeenCalled();
    expect(props.onLoadRemoteDataset).not.toHaveBeenCalled();
  });

  it('keeps a connected Google session when the dialog closes', async () => {
    configureDrive(true);
    const disconnect = vi.spyOn(googleDriveAuth, 'disconnect');
    render(<DatasetAccountButtons {...createProps()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Google Drive account' }));
    await waitFor(() => expect(loadGoogleOAuthSdk).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole('button', { name: 'Close account dialog' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(googleDriveAuth.getSnapshot()).toEqual({ status: 'connected', error: null });
    expect(disconnect).not.toHaveBeenCalled();
  });

  it('keeps a connected Hugging Face session when the dialog closes', () => {
    vi.spyOn(hfAuth, 'getSnapshot').mockReturnValue({ status: 'connected', identity: { username: 'test-user' }, error: null });
    const disconnect = vi.spyOn(hfAuth, 'disconnect');
    render(<DatasetAccountButtons {...createProps()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Hugging Face account' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close account dialog' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(disconnect).not.toHaveBeenCalled();
  });

  it.each([
    { state: 'signed out without sign-in', setup: () => {}, description: 'Load a public dataset by URL. Hugging Face sign-in is unavailable in this viewer.' },
    { state: 'signed out with sign-in available', setup: () => {
      vi.stubEnv('VITE_HF_AUTH_ENABLED', 'true');
      vi.stubEnv('VITE_HF_OAUTH_CLIENT_ID', 'hf-test-client');
      vi.stubEnv('VITE_HF_OAUTH_REDIRECT_URI', `${window.location.origin}/hf-callback.html`);
    }, description: 'Sign in to open private datasets. Allows reading private datasets and gated datasets you can access.' },
    { state: 'connected', setup: () => {
      vi.spyOn(hfAuth, 'getSnapshot').mockReturnValue({ status: 'connected', identity: { username: 'test-user' }, error: null });
    }, description: 'Load a public or private dataset.' },
  ])('describes Hugging Face loading when $state', ({ setup, description }) => {
    setup();
    render(<DatasetAccountButtons {...createProps()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Hugging Face account' }));
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription(description);
  });

  it('clears a stale script error when reopening the account dialog succeeds', async () => {
    const oauth = configureDrive();
    vi.mocked(loadGoogleOAuthSdk).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(oauth.sdk);
    render(<DatasetAccountButtons {...createProps()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Google Drive account' }));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Close account dialog' }));
    fireEvent.click(screen.getByRole('button', { name: 'Google Drive account' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeEnabled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
