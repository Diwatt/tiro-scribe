jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));
jest.mock('expo-battery', () => ({
    BatteryState: { UNKNOWN: 0, UNPLUGGED: 1, CHARGING: 2, FULL: 3 },
    addBatteryStateListener: jest.fn(),
}));
jest.mock(
    'expo-network',
    () => ({
        getNetworkStateAsync: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
    }),
);
jest.mock(
    'expo-intent-launcher',
    () => ({
        ActivityAction: { WIRELESS_SETTINGS: 'android.settings.WIRELESS_SETTINGS' },
        openSettings: jest.fn(async () => {}),
    }),
);

import { observable } from '@legendapp/state';
import type { ModelConfig } from '@/Api';
import type { AppLogger } from '@/Core/AppLogger';
import { DownloadNetworkRefusal, ModelDownloadBlockedException } from '@/Exception';
import type { Downloader } from '@/InferenceModel/Installation/Downloader';
import type { Installer } from '@/InferenceModel/Installation/Installer';
import type { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';
import { ModelDownloadTracker } from '@/InferenceModel/Installation/ModelDownloadTracker';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';
import type { AppRouter } from '@/Core/AppRouter';
import { Localization } from '@/Localization';
import { ModelFormatter } from '@/ViewModel/ModelCatalog/ModelFormatter';
import { ModelGroupKey } from '@/ViewModel/ModelCatalog/Value/ModelGroupKey';
import { SettingsFormatter } from '@/ViewModel/Settings/SettingsFormatter';

import { ModelCatalogPresenter } from '@/ViewModel/ModelCatalog/ModelCatalogPresenter';
import { ModelCatalogState } from '@/ViewModel/ModelCatalog/ModelCatalogState';

const localization = new Localization();
const ll = localization.getLL();
const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const makeConfig = (capability: string): ModelConfig => ({
    capability,
    id: `${capability}-model`,
    version: '1.0.0',
    files: [{ url: `https://example.org/${capability}.pte`, hash: 'hash', sizeBytes: 1_000_000 }],
    minAppVersion: '1.0.0',
});

const makeDownload = (capability: string, state: DownloadState): ModelDownload => {
    const state$ = observable(state);

    return {
        capability,
        config: makeConfig(capability),
        state$,
        progress$: observable(0),
        currentFileName$: observable<string | undefined>(undefined),
        currentFileProgress$: observable(0),
        getState: (): DownloadState => state$.get(),
    } as unknown as ModelDownload;
};

const makeState = () => {
    const modelInstall = {
        downloadProgress$: observable(new ModelDownloadTracker()),
        beginModelDownload: jest.fn(async (): Promise<void> => {}),
        proceedWithCellularDownload: jest.fn(async (): Promise<void> => {}),
        openWifiSettings: jest.fn(async (): Promise<void> => {}),
        downloadSizeMB$: observable(0),
    };
    const downloader = { retryDownload: jest.fn(async (): Promise<void> => {}) };
    const installer = { getTotalDownloadSizeMB: jest.fn(async (): Promise<number> => 900) };
    const logger = makeLogger();
    const modelsFormatter = new ModelFormatter(localization, new SettingsFormatter(localization));
    const appRouter = { back: jest.fn(), open: jest.fn() };
    const presenter = new ModelCatalogPresenter(localization, modelsFormatter);
    const state = new ModelCatalogState(
        appRouter as unknown as AppRouter,
        modelInstall,
        downloader as unknown as Downloader,
        installer as unknown as Installer,
        localization,
        logger,
        presenter,
    );

    const setDownloads = (downloads: ModelDownload[]): void => {
        const progress = new ModelDownloadTracker();
        progress.setDownloads(downloads);
        modelInstall.downloadProgress$.set(progress);
    };

    return { state, appRouter, modelInstall, downloader, installer, logger, setDownloads };
};

describe('ModelCatalogState.getDownloads', () => {
    it('reads the live download list from the home', () => {
        const { state, setDownloads } = makeState();
        const vad = makeDownload('vad', DownloadState.Downloading);
        setDownloads([vad]);

        expect(state.getDownloads()).toEqual([vad]);
    });
});

describe('ModelCatalogState storage rows', () => {
    it('returns no row while no download is known', () => {
        const { state } = makeState();

        expect(state.storageRows$.get()).toEqual([]);
    });

    it('fills the storage rows with the real model names and sizes', () => {
        const { state, setDownloads } = makeState();
        const settingsFormatter = new SettingsFormatter(localization);
        setDownloads([
            makeDownload('vad', DownloadState.Completed),
            makeDownload('pitch', DownloadState.Completed),
            makeDownload('speaker_id', DownloadState.Completed),
            makeDownload('asr', DownloadState.Completed),
            makeDownload('llm', DownloadState.Completed),
        ]);

        const rows = state.storageRows$.get();

        expect(rows.map((row) => row.title)).toEqual([
            ll.storagePage.transcription(),
            ll.storagePage.summary(),
            ll.storagePage.voice(),
        ]);
        expect(rows[0].detail).toBe('asr-model');
        expect(rows[0].value).toBe(settingsFormatter.getSizeLabel(1_000_000));
        expect(rows[1].detail).toBe('llm-model');
        expect(rows[2].detail).toBe('vad-model · pitch-model · speaker_id-model');
        expect(rows[2].value).toBe(settingsFormatter.getSizeLabel(3_000_000));
    });
});

describe('ModelCatalogState.load', () => {
    it('loads the downloads when the home has none yet', async () => {
        const { state, modelInstall, setDownloads } = makeState();
        const vad = makeDownload('vad', DownloadState.Completed);
        modelInstall.beginModelDownload.mockImplementation(async () => {
            setDownloads([vad]);
        });

        await state.load();

        expect(modelInstall.beginModelDownload).toHaveBeenCalledTimes(1);
        expect(state.getDownloads()).toEqual([vad]);
        expect(state.isLoadFailed$.get()).toBe(false);
    });

    it('keeps the downloads already loaded by the home', async () => {
        const { state, modelInstall, setDownloads } = makeState();
        setDownloads([makeDownload('vad', DownloadState.Downloading)]);

        await state.load();

        expect(modelInstall.beginModelDownload).not.toHaveBeenCalled();
    });

    it('opens the Wi-Fi modal when the cellular policy refuses', async () => {
        const { state, modelInstall } = makeState();
        modelInstall.downloadSizeMB$.set(680);
        modelInstall.beginModelDownload.mockRejectedValue(
            new ModelDownloadBlockedException(DownloadNetworkRefusal.WifiRequired),
        );

        await state.load();

        expect(state.isWifiModalVisible$.get()).toBe(true);
        expect(state.isUnknownConnection$.get()).toBe(false);
        expect(state.downloadSizeMB$.get()).toBe(680);
        expect(state.isLoadFailed$.get()).toBe(false);
    });

    it('asks the catalogue size from the installer when the home has none and flags an unknown connection', async () => {
        const { state, modelInstall, installer } = makeState();
        installer.getTotalDownloadSizeMB.mockResolvedValue(1234);
        modelInstall.beginModelDownload.mockRejectedValue(
            new ModelDownloadBlockedException(DownloadNetworkRefusal.UnknownConnection),
        );

        await state.load();

        expect(state.isUnknownConnection$.get()).toBe(true);
        expect(state.downloadSizeMB$.get()).toBe(1234);
    });

    it('reports zero size when the catalogue size cannot be read', async () => {
        const { state, modelInstall, installer } = makeState();
        installer.getTotalDownloadSizeMB.mockRejectedValue(new Error('offline'));
        modelInstall.beginModelDownload.mockRejectedValue(
            new ModelDownloadBlockedException(DownloadNetworkRefusal.Offline),
        );

        await state.load();

        expect(state.downloadSizeMB$.get()).toBe(0);
        expect(state.isWifiModalVisible$.get()).toBe(true);
    });

    it('shows the load failure notice and logs an unexpected error', async () => {
        const { state, modelInstall, logger } = makeState();
        modelInstall.beginModelDownload.mockRejectedValue(new Error('api down'));

        await state.load();

        expect(state.view$.get().errorLabel).toBe(ll.models.loadFailed());
        expect(logger.warn).toHaveBeenCalledWith('[ModelCatalogState] load failed', { message: 'api down' });
    });
});

describe('ModelCatalogState.retry', () => {
    it('loads again when nothing has loaded yet', async () => {
        const { state, modelInstall } = makeState();

        await state.retry();

        expect(modelInstall.beginModelDownload).toHaveBeenCalledTimes(1);
    });

    it('retries every failed or cancelled download across the groups', async () => {
        const { state, downloader, setDownloads } = makeState();
        const vad = makeDownload('vad', DownloadState.Failed);
        const pitch = makeDownload('pitch', DownloadState.Completed);
        const speaker = makeDownload('speaker_id', DownloadState.Cancelled);
        const asr = makeDownload('asr', DownloadState.Pending);
        const llm = makeDownload('llm', DownloadState.Failed);
        setDownloads([vad, pitch, speaker, asr, llm]);

        await state.retry();

        expect(downloader.retryDownload).toHaveBeenCalledTimes(3);
        expect(downloader.retryDownload).toHaveBeenCalledWith(vad, localization.getLocale());
        expect(downloader.retryDownload).toHaveBeenCalledWith(speaker, localization.getLocale());
        expect(downloader.retryDownload).toHaveBeenCalledWith(llm, localization.getLocale());
    });

    it('retries only the failed downloads of the named row', async () => {
        const { state, downloader, setDownloads } = makeState();
        const vad = makeDownload('vad', DownloadState.Failed);
        const pitch = makeDownload('pitch', DownloadState.Failed);
        const llm = makeDownload('llm', DownloadState.Failed);
        setDownloads([vad, pitch, llm]);

        await state.retry(ModelGroupKey.VoiceDetection);

        expect(downloader.retryDownload).toHaveBeenCalledTimes(2);
        expect(downloader.retryDownload).toHaveBeenCalledWith(vad, localization.getLocale());
        expect(downloader.retryDownload).toHaveBeenCalledWith(pitch, localization.getLocale());
    });

    it('does nothing when the row holds no failed download', async () => {
        const { state, downloader, setDownloads } = makeState();
        setDownloads([makeDownload('llm', DownloadState.Completed)]);

        await state.retry(ModelGroupKey.Summary);

        expect(downloader.retryDownload).not.toHaveBeenCalled();
    });

    it('opens the Wi-Fi modal when the retry is refused by the network policy', async () => {
        const { state, modelInstall, downloader, setDownloads } = makeState();
        modelInstall.downloadSizeMB$.set(680);
        setDownloads([makeDownload('vad', DownloadState.Failed)]);
        downloader.retryDownload.mockRejectedValue(
            new ModelDownloadBlockedException(DownloadNetworkRefusal.WifiRequired),
        );

        await state.retry();

        expect(state.isWifiModalVisible$.get()).toBe(true);
        expect(state.downloadSizeMB$.get()).toBe(680);
        expect(state.isLoadFailed$.get()).toBe(false);
    });

    it('logs a failed retry without showing the load error', async () => {
        const { state, downloader, logger, setDownloads } = makeState();
        setDownloads([makeDownload('vad', DownloadState.Failed)]);
        downloader.retryDownload.mockRejectedValue(new Error('disk full'));

        await state.retry();

        expect(logger.warn).toHaveBeenCalledWith('[ModelCatalogState] retry failed', { message: 'disk full' });
        expect(state.isLoadFailed$.get()).toBe(false);
    });
});

describe('ModelCatalogState view', () => {
    it('builds the four capability rows in the view', () => {
        const { state, setDownloads } = makeState();
        setDownloads([makeDownload('vad', DownloadState.Downloading)]);

        expect(state.view$.get().rows).toHaveLength(4);
        expect(state.view$.get().errorLabel).toBeNull();
    });

    it('goes back on demand', () => {
        const { state, appRouter } = makeState();

        state.goBack();

        expect(appRouter.back).toHaveBeenCalledTimes(1);
    });
});

describe('ModelCatalogState network modal', () => {
    it('hides the modal on close', () => {
        const { state } = makeState();
        state.isWifiModalVisible$.set(true);

        state.closeWifiModal();

        expect(state.isWifiModalVisible$.get()).toBe(false);
    });

    it('opens the system Wi-Fi settings and hides the modal', async () => {
        const { state, modelInstall } = makeState();
        state.isWifiModalVisible$.set(true);

        await state.openWifiSettings();

        expect(modelInstall.openWifiSettings).toHaveBeenCalledTimes(1);
        expect(state.isWifiModalVisible$.get()).toBe(false);
    });

    it('grants the cellular consent from the modal', async () => {
        const { state, modelInstall } = makeState();
        state.isWifiModalVisible$.set(true);

        await state.downloadAnyway();

        expect(modelInstall.proceedWithCellularDownload).toHaveBeenCalledTimes(1);
        expect(state.isWifiModalVisible$.get()).toBe(false);
    });

    it('keeps the modal open when the consent still cannot download', async () => {
        const { state, modelInstall } = makeState();
        modelInstall.downloadSizeMB$.set(680);
        modelInstall.proceedWithCellularDownload.mockRejectedValue(
            new ModelDownloadBlockedException(DownloadNetworkRefusal.Offline),
        );

        await state.downloadAnyway();

        expect(state.isWifiModalVisible$.get()).toBe(true);
    });

    it('shows the load error when the consent fails unexpectedly', async () => {
        const { state, modelInstall, logger } = makeState();
        modelInstall.proceedWithCellularDownload.mockRejectedValue(new Error('boom'));

        await state.downloadAnyway();

        expect(state.view$.get().errorLabel).toBe(ll.models.loadFailed());
        expect(logger.warn).toHaveBeenCalledWith('[ModelCatalogState] download consent failed', {
            message: 'boom',
        });
    });
});
