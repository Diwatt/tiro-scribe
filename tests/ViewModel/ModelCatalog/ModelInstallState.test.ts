jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));
jest.mock('expo-network', () => ({
    getNetworkStateAsync: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
}));
jest.mock('expo-intent-launcher', () => ({
    ActivityAction: { WIRELESS_SETTINGS: 'android.settings.WIRELESS_SETTINGS' },
    openSettings: jest.fn(async () => {}),
}));

import { observable } from '@legendapp/state';
import type { AppLogger } from '@/Core/AppLogger';
import { ApiClientException, DownloadNetworkRefusal, ModelDownloadBlockedException } from '@/Exception';
import type { ConfigProvider } from '@/InferenceModel/Installation/ConfigProvider';
import type { Downloader } from '@/InferenceModel/Installation/Downloader';
import { DownloadNetworkAuthorizer } from '@/InferenceModel/Installation/DownloadNetworkAuthorizer';
import { Installer } from '@/InferenceModel/Installation/Installer';
import type { ModelConfigResolver } from '@/InferenceModel/Installation/ModelConfigResolver';
import type { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';
import { ModelDownloadTracker } from '@/InferenceModel/Installation/ModelDownloadTracker';
import { ConnectionKind, type NetworkStateReader } from '@/InferenceModel/Installation/NetworkStateReader';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';
import { Localization } from '@/Localization';
import type { AppStateObserver } from '@/Pipeline';
import type { DeviceSettingsOpener } from '@/Service/DeviceSettingsOpener';
import { ModelInstallState } from '@/ViewModel/ModelCatalog/ModelInstallState';
import { InstallCollection } from '@/ViewModel/ModelCatalog/Value/InstallCollection';
import { ModelInstallStatus } from '@/ViewModel/ModelCatalog/Value/ModelInstallStatus';
import { ModelFormatter } from '@/ViewModel/ModelCatalog/ModelFormatter';
import { SettingsFormatter } from '@/ViewModel/Settings/SettingsFormatter';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const tick = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 0));
};

describe('ModelInstallState', () => {
    let connectionKind: ConnectionKind;
    let connectionListeners: ((connection: ConnectionKind) => void)[];
    let authorizer: DownloadNetworkAuthorizer;
    let downloader: { retryDownload: jest.Mock<Promise<void>, [ModelDownload, string?]> };
    let deviceSettingsOpener: { openWifiSettings: jest.Mock<Promise<void>, []> };
    let foregroundListeners: (() => void)[];
    let state: ModelInstallState;
    const localization = new Localization();
    const modelsFormatter = new ModelFormatter(localization, new SettingsFormatter(localization));

    const emitConnection = (kind: ConnectionKind): void => {
        connectionKind = kind;
        for (const listener of [...connectionListeners]) {
            listener(kind);
        }
    };

    const emitForeground = (): void => {
        for (const listener of [...foregroundListeners]) {
            listener();
        }
    };

    const makeDownload = (
        capability: string,
        downloadState: DownloadState,
        progress = 0,
        sizeBytes = 1_000_000,
    ): { download: ModelDownload; state$: ReturnType<typeof observable<DownloadState>> } => {
        const state$ = observable(downloadState);
        const download = {
            capability,
            config: {
                capability,
                id: `${capability}-model`,
                version: '1.0.0',
                files: [{ url: `https://example.org/${capability}.pte`, hash: 'hash', sizeBytes }],
                minAppVersion: '1.0.0',
            },
            state$,
            progress$: observable(progress),
            currentFileName$: observable<string | undefined>(undefined),
            currentFileProgress$: observable(0),
            getState: (): DownloadState => state$.get(),
        } as unknown as ModelDownload;

        return { download, state$ };
    };

    const setDownloads = (downloads: ModelDownload[]): void => {
        const progress = new ModelDownloadTracker();
        progress.setDownloads(downloads);
        state.downloadProgress$.set(progress);
    };

    /** The real authorizer decides; the stubbed installer's downloader delegates to
     * it, so the tests exercise the one decision and the install state's reaction. */
    const makeInstaller = (isInstalled = false): Installer =>
        new Installer(
            localization,
            {
                download: jest.fn(async (): Promise<ModelDownload> => {
                    await authorizer.assertDownloadAllowed();

                    return {
                        capability: 'vad',
                        config: {
                            capability: 'vad',
                            id: 'vad-model',
                            version: '1.0.0',
                            files: [{ url: 'https://example.org/vad.pte', hash: 'hash', sizeBytes: 900 * 1024 * 1024 }],
                            minAppVersion: '1.0.0',
                        },
                        state$: observable(DownloadState.Completed),
                        progress$: observable(0),
                        getState: () => DownloadState.Completed,
                        getError: () => undefined,
                    } as unknown as ModelDownload;
                }),
            } as unknown as Downloader,
            { isInstalled: jest.fn(async () => isInstalled) } as unknown as ModelConfigResolver,
            { getTotalSize: jest.fn(async () => 900 * 1024 * 1024) } as unknown as ConfigProvider,
        );

    const makeFailingInstaller = (): Installer =>
        new Installer(
            localization,
            {
                download: jest.fn(async (): Promise<ModelDownload> => {
                    throw new ApiClientException('Request failed. Please check your connection and retry.', 'FETCH_FAILED');
                }),
            } as unknown as Downloader,
            { isInstalled: jest.fn(async () => false) } as unknown as ModelConfigResolver,
            { getTotalSize: jest.fn(async () => 0) } as unknown as ConfigProvider,
        );

    const buildState = (installer: Installer = makeInstaller(), logger: AppLogger = makeLogger()): void => {
        const appStateObserver = {
            onForeground: jest.fn((listener: () => void): (() => void) => {
                foregroundListeners.push(listener);

                return (): void => {
                    foregroundListeners = foregroundListeners.filter((entry) => entry !== listener);
                };
            }),
        };
        state = new ModelInstallState(
            logger,
            new InstallCollection(installer, downloader as unknown as Downloader, authorizer),
            deviceSettingsOpener as unknown as DeviceSettingsOpener,
            modelsFormatter,
            localization,
            appStateObserver as unknown as AppStateObserver,
        );
    };

    beforeEach(() => {
        connectionKind = ConnectionKind.Unmetered;
        connectionListeners = [];
        foregroundListeners = [];
        downloader = {
            retryDownload: jest.fn(async (_download: ModelDownload, _locale?: string): Promise<void> => {}),
        };
        deviceSettingsOpener = { openWifiSettings: jest.fn(async () => {}) };
        authorizer = new DownloadNetworkAuthorizer({
            read: async () => connectionKind,
            onChange: (listener: (connection: ConnectionKind) => void): (() => void) => {
                connectionListeners.push(listener);

                return (): void => {
                    connectionListeners = connectionListeners.filter((entry) => entry !== listener);
                };
            },
        } as unknown as NetworkStateReader);
    });

    it('presents the wifi modal when the authorizer refuses on cellular', async () => {
        connectionKind = ConnectionKind.Cellular;
        buildState();
        await state.ensureSetupComplete();

        expect(state.setupModalVisible$.get()).toBe(true);
        expect(state.isUnknownConnection$.get()).toBe(false);
        expect(state.downloadSizeMB$.get()).toBe(900);
        expect(state.getInstallSummary().status).toBe(ModelInstallStatus.NotInstalled);
    });

    it('presents the modal with the honest notice when the interface is unreadable', async () => {
        connectionKind = ConnectionKind.Unknown;
        buildState();
        await state.ensureSetupComplete();

        expect(state.setupModalVisible$.get()).toBe(true);
        expect(state.isUnknownConnection$.get()).toBe(true);
        expect(state.downloadSizeMB$.get()).toBe(900);
    });

    it('marks the installation paused when the device is offline', async () => {
        connectionKind = ConnectionKind.Offline;
        buildState();
        await state.ensureSetupComplete();

        expect(state.isOffline$.get()).toBe(true);
        expect(state.setupModalVisible$.get()).toBe(false);
        expect(state.getInstallSummary().status).toBe(ModelInstallStatus.Paused);
    });

    it('an unreachable API marks the installation failed instead of rejecting the boot', async () => {
        buildState(makeFailingInstaller());

        await expect(state.ensureSetupComplete()).resolves.toBeUndefined();

        expect(state.isInstallStartFailed$.get()).toBe(true);
        expect(state.setupModalVisible$.get()).toBe(false);
        expect(state.getInstallSummary().status).toBe(ModelInstallStatus.Failed);
    });

    it('reads the catalogue total for the not-installed panel and keeps it after closing the modal', async () => {
        connectionKind = ConnectionKind.Cellular;
        buildState();
        await state.ensureSetupComplete();

        const summary = state.getInstallSummary();
        expect(summary.totalBytes).toBe(900 * 1024 * 1024);
        expect(summary.downloadedBytes).toBe(0);

        state.closeSetupModal();

        expect(state.setupModalVisible$.get()).toBe(false);
        expect(state.getInstallSummary().status).toBe(ModelInstallStatus.NotInstalled);
    });

    it('unblocks recording by itself when the last download completes', () => {
        buildState();
        const vad = makeDownload('vad', DownloadState.Downloading, 40);
        const asr = makeDownload('asr', DownloadState.Pending, 0);
        setDownloads([vad.download, asr.download]);

        expect(state.getInstallSummary().status).toBe(ModelInstallStatus.Installing);
        expect(state.isRecordingBlocked()).toBe(true);

        vad.state$.set(DownloadState.Failed);
        expect(state.getInstallSummary().status).toBe(ModelInstallStatus.Failed);

        vad.state$.set(DownloadState.Paused);
        expect(state.getInstallSummary().status).toBe(ModelInstallStatus.Paused);

        vad.state$.set(DownloadState.Pending);
        expect(state.getInstallSummary().status).toBe(ModelInstallStatus.NotInstalled);

        vad.state$.set(DownloadState.Completed);
        asr.state$.set(DownloadState.Completed);
        expect(state.getInstallSummary().status).toBe(ModelInstallStatus.Ready);
        expect(state.isRecordingBlocked()).toBe(false);
    });

    it('skips the download and unblocks recording when the installer sees every model', async () => {
        buildState(makeInstaller(true));

        await state.ensureSetupComplete();

        expect(state.isAllModelsInstalled$.get()).toBe(true);
        expect(state.getInstallSummary().status).toBe(ModelInstallStatus.Ready);
        expect(state.isRecordingBlocked()).toBe(false);
    });

    it('starts the download once the cellular consent is granted', async () => {
        connectionKind = ConnectionKind.Cellular;
        buildState();
        await state.ensureSetupComplete();
        expect(state.setupModalVisible$.get()).toBe(true);

        await state.proceedWithCellularDownload();

        expect(state.setupModalVisible$.get()).toBe(false);
        expect(state.downloadProgress$.get()).toBeInstanceOf(ModelDownloadTracker);
        expect(state.getInstallSummary().status).toBe(ModelInstallStatus.Ready);
    });

    it('starts the installation from the panel action when online', async () => {
        buildState();

        await state.startInstallation();

        expect(state.getInstallSummary().status).toBe(ModelInstallStatus.Ready);
        expect(state.isInstallStartFailed$.get()).toBe(false);
    });

    it('marks a failed installation start when the catalogue is unreachable', async () => {
        buildState(makeFailingInstaller());

        await state.startInstallation();

        expect(state.isInstallStartFailed$.get()).toBe(true);
        expect(state.getInstallSummary().status).toBe(ModelInstallStatus.Failed);
    });

    it('retries the failed downloads from the panel action', async () => {
        buildState();
        const vad = makeDownload('vad', DownloadState.Failed, 40);
        const asr = makeDownload('asr', DownloadState.Completed, 100);
        setDownloads([vad.download, asr.download]);

        await state.retryInstallation();

        expect(downloader.retryDownload).toHaveBeenCalledTimes(1);
        expect(downloader.retryDownload).toHaveBeenCalledWith(vad.download, localization.getLocale());
    });

    it('starts from scratch when retrying without any download list', async () => {
        buildState();

        await state.retryInstallation();

        expect(state.getInstallSummary().status).toBe(ModelInstallStatus.Ready);
    });

    it('opens the wifi modal when the retry is refused by the network policy', async () => {
        connectionKind = ConnectionKind.Cellular;
        buildState();
        const vad = makeDownload('vad', DownloadState.Failed, 40);
        setDownloads([vad.download]);
        downloader.retryDownload.mockRejectedValue(
            new ModelDownloadBlockedException(DownloadNetworkRefusal.WifiRequired),
        );

        await state.retryInstallation();

        expect(state.setupModalVisible$.get()).toBe(true);
        expect(state.downloadSizeMB$.get()).toBe(900);
    });

    it('marks a failed retry on an unexpected error', async () => {
        const logger = makeLogger();
        buildState(makeInstaller(), logger);
        const vad = makeDownload('vad', DownloadState.Failed, 40);
        setDownloads([vad.download]);
        downloader.retryDownload.mockRejectedValue(new Error('disk full'));

        await state.retryInstallation();

        expect(logger.warn).toHaveBeenCalledWith('[ModelInstallState] retry failed', { message: 'disk full' });
        expect(state.isInstallStartFailed$.get()).toBe(true);
    });

    it('opens the system settings and resumes the download once the network allows it again', async () => {
        connectionKind = ConnectionKind.Cellular;
        buildState();
        const vad = makeDownload('vad', DownloadState.Failed, 40);
        setDownloads([vad.download]);

        await state.openWifiSettings();
        downloader.retryDownload.mockImplementation(async (): Promise<void> => {
            vad.state$.set(DownloadState.Completed);
        });
        emitConnection(ConnectionKind.Unmetered);
        await tick();

        expect(deviceSettingsOpener.openWifiSettings).toHaveBeenCalledTimes(1);
        expect(downloader.retryDownload).toHaveBeenCalledWith(vad.download, localization.getLocale());
    });

    it('pauses when the connection drops mid-installation and retries when it returns', async () => {
        buildState();
        const vad = makeDownload('vad', DownloadState.Downloading, 40);
        setDownloads([vad.download]);

        emitConnection(ConnectionKind.Offline);

        expect(state.isOffline$.get()).toBe(true);
        expect(state.getInstallSummary().status).toBe(ModelInstallStatus.Paused);

        vad.state$.set(DownloadState.Failed);
        downloader.retryDownload.mockImplementation(async (): Promise<void> => {
            vad.state$.set(DownloadState.Completed);
        });
        emitConnection(ConnectionKind.Unmetered);
        await tick();
        await tick();

        expect(state.isOffline$.get()).toBe(false);
        expect(downloader.retryDownload).toHaveBeenCalledWith(vad.download, localization.getLocale());
        expect(state.getInstallSummary().status).toBe(ModelInstallStatus.Ready);
    });

    it('starts the installation when the network returns before any download began', async () => {
        connectionKind = ConnectionKind.Offline;
        buildState();
        await state.ensureSetupComplete();
        expect(state.getInstallSummary().status).toBe(ModelInstallStatus.Paused);

        emitConnection(ConnectionKind.Unmetered);
        await tick();
        await tick();

        expect(state.getInstallSummary().status).toBe(ModelInstallStatus.Ready);
    });

    it('resumes a failed download when the app returns to the foreground', async () => {
        buildState();
        const vad = makeDownload('vad', DownloadState.Failed, 40);
        setDownloads([vad.download]);
        downloader.retryDownload.mockImplementation(async (): Promise<void> => {
            vad.state$.set(DownloadState.Completed);
        });

        emitForeground();
        await tick();

        expect(downloader.retryDownload).toHaveBeenCalledWith(vad.download, localization.getLocale());
    });

    it('leaves a download still in flight untouched when the app returns to the foreground', async () => {
        buildState();
        const vad = makeDownload('vad', DownloadState.Downloading, 40);
        setDownloads([vad.download]);

        emitForeground();
        await tick();

        expect(downloader.retryDownload).not.toHaveBeenCalled();
    });
});
