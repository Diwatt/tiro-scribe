/**
 * HomeState tests: the recent list and the free disk space are read at
 * construction and on every lifecycle processing-finished event.
 */

import type { MikroORM } from '@mikro-orm/sql';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { observable } from '@legendapp/state';
import { Container } from '@/Core/Container';
import type { AppLogger } from '@/Core/AppLogger';
import type { AppRouter } from '@/Core/AppRouter';
import { ApiClientException, DownloadNetworkRefusal, ModelDownloadBlockedException } from '@/Exception';
import { ENTITY_CLASSES, Patient, SpeechTurn, Transcription } from '@/Entity';
import { Encounter } from '@/Entity/Encounter';
import { Therapist } from '@/Entity/Therapist';
import { ModelDownloadProgress } from '@/InferenceModel/Installation/ModelDownloadProgress';
import { DownloadNetworkAuthorizer } from '@/InferenceModel/Installation/DownloadNetworkAuthorizer';
import { DownloadState } from '@/InferenceModel/Installation/Value/DownloadState';
import { Installer } from '@/InferenceModel/Installation/Installer';
import type { ConfigProvider } from '@/InferenceModel/Installation/ConfigProvider';
import type { Downloader } from '@/InferenceModel/Installation/Downloader';
import type { ModelConfigResolver } from '@/InferenceModel/Installation/ModelConfigResolver';
import type { ModelDownload } from '@/InferenceModel/Installation/ModelDownload';
import { ConnectionKind, type NetworkStateReader } from '@/InferenceModel/Installation/NetworkStateReader';
import { DeviceState, PipelineLifecycle, SystemDeviceStateReader, ThermalStatus } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { PatientRepository } from '@/Repository/PatientRepository';
import { EncounterPreviewFormatter } from '@/ViewData/Encounter/EncounterPreviewFormatter';
import { EncounterScreenFormatter } from '@/ViewData/Encounter/EncounterScreenFormatter';
import { TurnTimingResolver } from '@/ViewData/Encounter/TurnTimingResolver';
import { PatientFormatter } from '@/ViewData/Patient/PatientFormatter';
import { ModelInstallStatus } from '@/ViewData/Models/ModelInstallStatus';
import { ModelsFormatter } from '@/ViewData/Models/ModelsFormatter';
import { SettingsFormatter } from '@/ViewData/Settings/SettingsFormatter';
import { Localization } from '@/Localization';
import type { DiskSpaceReader } from '@/Service/DiskSpaceReader';
import type { WifiVerifier } from '@/Service/WifiVerifier';
import { EncounterPreviewLoader } from '@/State/Encounter/EncounterPreviewLoader';
import { HomeSubjectPromptLoader } from '@/State/Home/HomeSubjectPromptLoader';
import { HomeState } from '@/State/Home/HomeState';
import { createTestOrm } from '../../helpers/mikroOrm';

dayjs.extend(utc);

const makeHomeFormatters = (): {
    patientFormatter: PatientFormatter;
    previewFormatter: EncounterPreviewFormatter;
} => {
    const formatterLocalization = new Localization();
    const patientFormatter = new PatientFormatter(
        formatterLocalization,
        new EncounterScreenFormatter(formatterLocalization, new TurnTimingResolver()),
    );

    return { patientFormatter, previewFormatter: new EncounterPreviewFormatter(formatterLocalization, patientFormatter) };
};

// The WifiVerifier arrives injected as a stub: the two expo ESM modules stay
// outside these tests, which exercise only the home reads and the download authorizer.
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

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

describe('HomeState', () => {
    let orm: InstanceType<typeof MikroORM>;
    let availableBytes: jest.Mock<number, []>;
    let encounterRepository: EncounterRepository;
    let patientRepository: PatientRepository;
    let processingListener: ((nbJobs: number) => void) | null;
    let homeState: HomeState;
    let authorizer: DownloadNetworkAuthorizer;
    let connectionKind: ConnectionKind;
    let connectionListeners: ((connection: ConnectionKind) => void)[];
    let downloader: { retryDownload: jest.Mock<Promise<void>, [ModelDownload, string?]> };
    const localization = new Localization();
    const modelsFormatter = new ModelsFormatter(localization, new SettingsFormatter(localization));

    const emitConnection = (kind: ConnectionKind): void => {
        connectionKind = kind;
        for (const listener of [...connectionListeners]) {
            listener(kind);
        }
    };

    const tick = async (): Promise<void> => {
        await new Promise((resolve) => setTimeout(resolve, 0));
    };

    const makeDownload = (
        capability: string,
        state: DownloadState,
        progress = 0,
        sizeBytes = 1_000_000,
    ): { download: ModelDownload; state$: ReturnType<typeof observable<DownloadState>>; progress$: ReturnType<typeof observable<number>> } => {
        const state$ = observable(state);
        const progress$ = observable(progress);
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
            progress$,
            currentFileName$: observable<string | undefined>(undefined),
            currentFileProgress$: observable(0),
            getState: (): DownloadState => state$.get(),
        } as unknown as ModelDownload;

        return { download, state$, progress$ };
    };

    const setDownloads = (downloads: ModelDownload[]): void => {
        const progress = new ModelDownloadProgress();
        progress.setDownloads(downloads);
        homeState.downloadProgress.set(progress);
    };

    /** The real authorizer decides; the stubbed installer's downloader delegates to
     * it, so the tests exercise the one decision and the home's reaction. */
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

    const buildState = (
        installer: Installer = {} as Installer,
        appRouter: AppRouter = {} as AppRouter,
        deviceStateReader: SystemDeviceStateReader = {
            read: jest.fn(async () => new DeviceState(ThermalStatus.Nominal, null, false, false, false, false, null, null)),
        } as unknown as SystemDeviceStateReader,
        logger: AppLogger = makeLogger(),
    ): void => {
        const lifecycle = {
            onProcessingFinished: jest.fn((listener: (nbJobs: number) => void): (() => void) => {
                processingListener = listener;

                return () => {};
            }),
        } as unknown as PipelineLifecycle;
        const { patientFormatter, previewFormatter } = makeHomeFormatters();
        homeState = new HomeState(
            logger,
            appRouter,
            installer,
            authorizer,
            new EncounterPreviewLoader(encounterRepository, patientRepository, previewFormatter),
            new HomeSubjectPromptLoader(
                encounterRepository,
                patientRepository,
                previewFormatter,
                patientFormatter,
                makeLogger(),
            ),
            lifecycle,
            { getAvailableBytes: availableBytes } as unknown as DiskSpaceReader,
            { isConnected: jest.fn(async () => true), openSettings: jest.fn(async () => {}) } as unknown as WifiVerifier,
            deviceStateReader,
            downloader as unknown as Downloader,
            modelsFormatter,
            localization,
        );
    };

    const seedEncounterWithTranscription = async (uuid: string, createdAt: string, excerpt: string): Promise<void> => {
        const em = orm.em;
        const therapist = new Therapist({});
        const encounter = new Encounter({
            uuid,
            encryptedAudioPaths: ['/audio/a.dat'],
            therapistId: therapist.uuid,
            languageTag: 'fr',
            createdAt: dayjs.utc(createdAt),
        });
        await em.persist(therapist);
        await em.persist(encounter);
        await em.flush();
        if (excerpt !== '') {
            await em.persist(
                new Transcription({
                    encounterId: encounter.uuid,
                    modelName: 'asr-whisper-large-v3-turbo-int8',
                    modelVersion: '3.1',
                    speechTurns: [new SpeechTurn(`turn-${uuid}`, 0, 1_200, excerpt, 'patient', 0.9)],
                }),
            );
            await em.flush();
        }
    };

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        availableBytes = jest.fn((): number => 41_000_000_000);
        encounterRepository = orm.em.getRepository(Encounter) as unknown as EncounterRepository;
        patientRepository = orm.em.getRepository(Patient) as unknown as PatientRepository;
        processingListener = null;
        connectionKind = ConnectionKind.Unmetered;
        connectionListeners = [];
        downloader = {
            retryDownload: jest.fn(async (_download: ModelDownload, _locale?: string): Promise<void> => {}),
        };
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

    afterEach(async () => {
        await orm.close(true);
    });

    it('reads the charging state from the device reader at construction', async () => {
        const chargingReader = {
            read: jest.fn(async () => new DeviceState(ThermalStatus.Nominal, null, false, false, true, false, 0.9, null)),
        } as unknown as SystemDeviceStateReader;
        buildState({} as Installer, {} as AppRouter, chargingReader);
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(homeState.isCharging.get()).toBe(true);
    });

    it('reads the free disk space at construction', async () => {
        buildState();

        expect(homeState.availableDiskBytes.get()).toBe(41_000_000_000);
    });

    it('rereads the free disk space when a processing pass finishes', async () => {
        buildState();
        availableBytes.mockReturnValue(39_000_000_000);

        processingListener?.(0);

        expect(homeState.availableDiskBytes.get()).toBe(39_000_000_000);
    });

    it('keeps the free disk space unknown when the platform cannot answer', async () => {
        availableBytes.mockImplementation((): number => {
            throw new Error('storage unavailable');
        });

        buildState();

        expect(homeState.availableDiskBytes.get()).toBeNull();
    });

    it('opens the transcription queue', () => {
        const push = jest.fn();
        buildState({} as Installer, { push } as unknown as AppRouter);

        homeState.openQueue();

        expect(push).toHaveBeenCalledWith(HomeState.QUEUE_PATH);
    });

    it('opens the full encounters list', () => {
        const push = jest.fn();
        buildState({} as Installer, { push } as unknown as AppRouter);

        homeState.openAllEncounters();

        expect(push).toHaveBeenCalledWith(HomeState.ALL_ENCOUNTERS_PATH);
    });

    it('opens the pre-encounter sheet once every required model is installed', () => {
        const push = jest.fn();
        buildState({} as Installer, { push } as unknown as AppRouter);
        homeState.isAllModelsInstalled.set(true);

        homeState.openPreEncounter();

        expect(push).toHaveBeenCalledWith(HomeState.PRE_ENCOUNTER_PATH);
    });

    it('keeps the pre-encounter sheet closed while the models are missing', () => {
        const push = jest.fn();
        buildState({} as Installer, { push } as unknown as AppRouter);

        homeState.openPreEncounter();

        expect(push).not.toHaveBeenCalled();
    });

    it('opens the models page', () => {
        const push = jest.fn();
        buildState({} as Installer, { push } as unknown as AppRouter);

        homeState.openModels();

        expect(push).toHaveBeenCalledWith(HomeState.MODELS_PATH);
    });

    it('opens the analysis follow-up for a pending encounter', () => {
        const push = jest.fn();
        buildState({} as Installer, { push } as unknown as AppRouter);

        homeState.openEncounter('enc-1', true);

        expect(push).toHaveBeenCalledWith(`${HomeState.ANALYSIS_PATH_PREFIX}enc-1`);
    });

    it('opens the encounter detail for a finished encounter', () => {
        const push = jest.fn();
        buildState({} as Installer, { push } as unknown as AppRouter);

        homeState.openEncounter('enc-1', false);

        expect(push).toHaveBeenCalledWith(`${HomeState.ENCOUNTER_PATH_PREFIX}enc-1`);
    });

    it('opens the voice identification screen for an encounter', () => {
        const push = jest.fn();
        buildState({} as Installer, { push } as unknown as AppRouter);

        homeState.openIdentification('enc-1');

        expect(push).toHaveBeenCalledWith(`${HomeState.IDENTIFY_PATH_PREFIX}enc-1`);
    });

    it('shows the subject prompt of a provisional voice waiting for confirmation', async () => {
        const therapist = new Therapist({});
        const patient = new Patient({ uuid: 'patient-provisional', isConfirmed: false, displayRank: 1 });
        const encounter = new Encounter({
            uuid: 'enc-provisional',
            patientId: patient.uuid,
            therapistId: therapist.uuid,
            createdAt: dayjs.utc('2026-11-04T10:30:00Z'),
        });
        await orm.em.persist(therapist);
        await orm.em.persist(patient);
        await orm.em.persist(encounter);
        await orm.em.flush();

        buildState();
        await tick();

        expect(homeState.subjectPrompt.get()?.encounterId).toBe('enc-provisional');
    });

    it('keeps the subject prompt empty when the loader fails', async () => {
        const failingLoader = {
            load: jest.fn(async (): Promise<never> => {
                throw new Error('read failed');
            }),
        } as unknown as HomeSubjectPromptLoader;
        homeState = new HomeState(
            makeLogger(),
            {} as AppRouter,
            {} as Installer,
            authorizer,
            new EncounterPreviewLoader(
                encounterRepository,
                patientRepository,
                makeHomeFormatters().previewFormatter,
            ),
            failingLoader,
            {
                onProcessingFinished: jest.fn(() => () => {}),
            } as unknown as PipelineLifecycle,
            { getAvailableBytes: availableBytes } as unknown as DiskSpaceReader,
            { isConnected: jest.fn(async () => true), openSettings: jest.fn(async () => {}) } as unknown as WifiVerifier,
            {
                read: jest.fn(async () => new DeviceState(ThermalStatus.Nominal, null, false, false, false, false, null, null)),
            } as unknown as SystemDeviceStateReader,
            downloader as unknown as Downloader,
            modelsFormatter,
            localization,
        );
        await tick();

        expect(homeState.subjectPrompt.get()).toBeNull();
    });

    it('lists the persisted encounters newest first with their transcript excerpt', async () => {
        await seedEncounterWithTranscription('enc-older', '2026-11-04T10:30:00Z', '');
        await seedEncounterWithTranscription('enc-newer', '2026-11-12T09:00:00Z', 'Rather better. I sleep a little more.');

        buildState();
        await tick();

        const recent = homeState.recentEncounters.get();
        expect(recent.map((preview) => preview.id)).toEqual(['enc-newer', 'enc-older']);
        expect(recent[0].excerpt).toBe('Rather better. I sleep a little more.');
        expect(recent[0].when).toMatch(/^12 Nov · \d{2}:\d{2}$/);
        expect(recent[1].excerpt).toBe('');
    });

    it('refreshes the recent list when a processing pass finishes', async () => {
        await seedEncounterWithTranscription('enc-first', '2026-11-04T10:30:00Z', '');

        buildState();
        await tick();
        expect(homeState.recentEncounters.get().map((preview) => preview.id)).toEqual(['enc-first']);

        await seedEncounterWithTranscription('enc-second', '2026-11-12T09:00:00Z', 'The opening words');
        processingListener?.(0);
        await tick();

        expect(homeState.recentEncounters.get().map((preview) => preview.id)).toEqual(['enc-second', 'enc-first']);
        expect(homeState.recentEncounters.get()[0].excerpt).toBe('The opening words');
    });

    it('presents the wifi modal when the authorizer refuses on cellular', async () => {
        connectionKind = ConnectionKind.Cellular;
        buildState(makeInstaller());
        await homeState.ensureSetupComplete();

        expect(homeState.setupModalVisible.get()).toBe(true);
        expect(homeState.isUnknownConnection.get()).toBe(false);
        expect(homeState.downloadSizeMB.get()).toBe(900);
        expect(homeState.getInstallSummary().status).toBe(ModelInstallStatus.NotInstalled);
    });

    it('presents the modal with the honest notice when the interface is unreadable', async () => {
        connectionKind = ConnectionKind.Unknown;
        buildState(makeInstaller());
        await homeState.ensureSetupComplete();

        expect(homeState.setupModalVisible.get()).toBe(true);
        expect(homeState.isUnknownConnection.get()).toBe(true);
        expect(homeState.downloadSizeMB.get()).toBe(900);
    });

    it('marks the installation paused when the device is offline', async () => {
        connectionKind = ConnectionKind.Offline;
        buildState(makeInstaller());
        await homeState.ensureSetupComplete();

        expect(homeState.isOffline.get()).toBe(true);
        expect(homeState.setupModalVisible.get()).toBe(false);
        expect(homeState.getInstallSummary().status).toBe(ModelInstallStatus.Paused);
    });

    it('an unreachable API marks the installation failed instead of rejecting the boot', async () => {
        const failingInstaller = new Installer(
            localization,
            {
                download: jest.fn(async (): Promise<ModelDownload> => {
                    throw new ApiClientException('Request failed. Please check your connection and retry.', 'FETCH_FAILED');
                }),
            } as unknown as Downloader,
            { isInstalled: jest.fn(async () => false) } as unknown as ModelConfigResolver,
            { getTotalSize: jest.fn(async () => 0) } as unknown as ConfigProvider,
        );
        buildState(failingInstaller);

        await expect(homeState.ensureSetupComplete()).resolves.toBeUndefined();

        expect(homeState.isInstallStartFailed.get()).toBe(true);
        expect(homeState.setupModalVisible.get()).toBe(false);
        expect(homeState.getInstallSummary().status).toBe(ModelInstallStatus.Failed);
    });

    it('reads the catalogue total for the not-installed panel and keeps it after closing the modal', async () => {
        connectionKind = ConnectionKind.Cellular;
        buildState(makeInstaller());
        await homeState.ensureSetupComplete();

        const summary = homeState.getInstallSummary();
        expect(summary.totalBytes).toBe(900 * 1024 * 1024);
        expect(summary.downloadedBytes).toBe(0);

        homeState.closeSetupModal();

        expect(homeState.setupModalVisible.get()).toBe(false);
        expect(homeState.getInstallSummary().status).toBe(ModelInstallStatus.NotInstalled);
    });

    it('unblocks recording by itself when the last download completes', () => {
        const push = jest.fn();
        buildState(makeInstaller(), { push } as unknown as AppRouter);
        const vad = makeDownload('vad', DownloadState.Downloading, 40);
        const asr = makeDownload('asr', DownloadState.Pending, 0);
        setDownloads([vad.download, asr.download]);

        expect(homeState.getInstallSummary().status).toBe(ModelInstallStatus.Installing);
        expect(homeState.isRecordingBlocked()).toBe(true);

        vad.state$.set(DownloadState.Failed);
        expect(homeState.getInstallSummary().status).toBe(ModelInstallStatus.Failed);

        vad.state$.set(DownloadState.Paused);
        expect(homeState.getInstallSummary().status).toBe(ModelInstallStatus.Paused);

        vad.state$.set(DownloadState.Pending);
        expect(homeState.getInstallSummary().status).toBe(ModelInstallStatus.NotInstalled);

        vad.state$.set(DownloadState.Completed);
        asr.state$.set(DownloadState.Completed);
        expect(homeState.getInstallSummary().status).toBe(ModelInstallStatus.Ready);
        expect(homeState.isRecordingBlocked()).toBe(false);

        homeState.openPreEncounter();
        expect(push).toHaveBeenCalledWith(HomeState.PRE_ENCOUNTER_PATH);
    });

    it('skips the download and unblocks recording when the installer sees every model', async () => {
        buildState(makeInstaller(true));

        await homeState.ensureSetupComplete();

        expect(homeState.isAllModelsInstalled.get()).toBe(true);
        expect(homeState.getInstallSummary().status).toBe(ModelInstallStatus.Ready);
        expect(homeState.isRecordingBlocked()).toBe(false);
    });

    it('starts the download once the cellular consent is granted', async () => {
        connectionKind = ConnectionKind.Cellular;
        buildState(makeInstaller());
        await homeState.ensureSetupComplete();
        expect(homeState.setupModalVisible.get()).toBe(true);

        await homeState.proceedWithCellularDownload();

        expect(homeState.setupModalVisible.get()).toBe(false);
        expect(homeState.downloadProgress.get()).toBeInstanceOf(ModelDownloadProgress);
        expect(homeState.getInstallSummary().status).toBe(ModelInstallStatus.Ready);
    });

    it('starts the installation from the panel action when online', async () => {
        buildState(makeInstaller());

        await homeState.startInstallation();

        expect(homeState.getInstallSummary().status).toBe(ModelInstallStatus.Ready);
        expect(homeState.isInstallStartFailed.get()).toBe(false);
    });

    it('marks a failed installation start when the catalogue is unreachable', async () => {
        const failingInstaller = new Installer(
            localization,
            {
                download: jest.fn(async (): Promise<ModelDownload> => {
                    throw new ApiClientException('Request failed. Please check your connection and retry.', 'FETCH_FAILED');
                }),
            } as unknown as Downloader,
            { isInstalled: jest.fn(async () => false) } as unknown as ModelConfigResolver,
            { getTotalSize: jest.fn(async () => 0) } as unknown as ConfigProvider,
        );
        buildState(failingInstaller);

        await homeState.startInstallation();

        expect(homeState.isInstallStartFailed.get()).toBe(true);
        expect(homeState.getInstallSummary().status).toBe(ModelInstallStatus.Failed);
    });

    it('retries the failed downloads from the panel action', async () => {
        buildState(makeInstaller());
        const vad = makeDownload('vad', DownloadState.Failed, 40);
        const asr = makeDownload('asr', DownloadState.Completed, 100);
        setDownloads([vad.download, asr.download]);

        await homeState.retryInstallation();

        expect(downloader.retryDownload).toHaveBeenCalledTimes(1);
        expect(downloader.retryDownload).toHaveBeenCalledWith(vad.download, localization.getLocale());
    });

    it('starts from scratch when retrying without any download list', async () => {
        buildState(makeInstaller());

        await homeState.retryInstallation();

        expect(homeState.getInstallSummary().status).toBe(ModelInstallStatus.Ready);
    });

    it('opens the wifi modal when the retry is refused by the network policy', async () => {
        connectionKind = ConnectionKind.Cellular;
        buildState(makeInstaller());
        const vad = makeDownload('vad', DownloadState.Failed, 40);
        setDownloads([vad.download]);
        downloader.retryDownload.mockRejectedValue(
            new ModelDownloadBlockedException(DownloadNetworkRefusal.WifiRequired),
        );

        await homeState.retryInstallation();

        expect(homeState.setupModalVisible.get()).toBe(true);
        expect(homeState.downloadSizeMB.get()).toBe(900);
    });

    it('marks a failed retry on an unexpected error', async () => {
        const logger = makeLogger();
        buildState(makeInstaller(), {} as AppRouter, undefined, logger);
        const vad = makeDownload('vad', DownloadState.Failed, 40);
        setDownloads([vad.download]);
        downloader.retryDownload.mockRejectedValue(new Error('disk full'));

        await homeState.retryInstallation();

        expect(logger.warn).toHaveBeenCalledWith('[HomeState] retry failed', { message: 'disk full' });
        expect(homeState.isInstallStartFailed.get()).toBe(true);
    });

    it('pauses when the connection drops mid-installation and retries when it returns', async () => {
        buildState(makeInstaller());
        const vad = makeDownload('vad', DownloadState.Downloading, 40);
        setDownloads([vad.download]);

        emitConnection(ConnectionKind.Offline);

        expect(homeState.isOffline.get()).toBe(true);
        expect(homeState.getInstallSummary().status).toBe(ModelInstallStatus.Paused);

        vad.state$.set(DownloadState.Failed);
        downloader.retryDownload.mockImplementation(async (): Promise<void> => {
            vad.state$.set(DownloadState.Completed);
        });
        emitConnection(ConnectionKind.Unmetered);
        await tick();
        await tick();

        expect(homeState.isOffline.get()).toBe(false);
        expect(downloader.retryDownload).toHaveBeenCalledWith(vad.download, localization.getLocale());
        expect(homeState.getInstallSummary().status).toBe(ModelInstallStatus.Ready);
    });

    it('starts the installation when the network returns before any download began', async () => {
        connectionKind = ConnectionKind.Offline;
        buildState(makeInstaller());
        await homeState.ensureSetupComplete();
        expect(homeState.getInstallSummary().status).toBe(ModelInstallStatus.Paused);

        emitConnection(ConnectionKind.Unmetered);
        await tick();
        await tick();

        expect(homeState.getInstallSummary().status).toBe(ModelInstallStatus.Ready);
    });

    it('rereads the recent list when the home screen gains focus', async () => {
        await seedEncounterWithTranscription('enc-before-focus', '2026-11-04T10:30:00Z', 'Earlier words.');
        buildState();
        await tick();
        await seedEncounterWithTranscription('enc-after-focus', '2026-11-12T09:00:00Z', 'New words.');

        await homeState.reloadRecentEncounters();

        expect(homeState.recentEncounters.get().map((preview) => preview.id)).toEqual([
            'enc-after-focus',
            'enc-before-focus',
        ]);
        expect(homeState.recentEncounters.get()[0].excerpt).toBe('New words.');
    });
});
