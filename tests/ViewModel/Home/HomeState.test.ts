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
jest.mock('expo-network', () => ({
    getNetworkStateAsync: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
}));
jest.mock('expo-intent-launcher', () => ({
    ActivityAction: { WIRELESS_SETTINGS: 'android.settings.WIRELESS_SETTINGS' },
    openSettings: jest.fn(async () => {}),
}));

import { observable } from '@legendapp/state';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import type { AppLogger } from '@/Core/AppLogger';
import type { AppRouter } from '@/Core/AppRouter';
import { Encounter } from '@/Entity/Encounter';
import { NamedPatient } from '@/Entity/Value/NamedPatient';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { Localization } from '@/Localization';
import { RoutePath } from '@/Navigation';
import { EncounterProgress, EncounterProgressInput, EncounterReadiness, type Clock, type PipelineLifecycle } from '@/Pipeline';
import type { DeviceMonitor } from '@/ViewModel/Device/DeviceMonitor';
import type { EncounterPreviewLoader } from '@/ViewModel/Encounter/List/EncounterPreviewLoader';
import type { ModelInstallState } from '@/ViewModel/Model/ModelInstallState';
import type { QueueState } from '@/ViewModel/Queue/QueueState';
import { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import { QueuedEncounterProgress } from '@/ViewModel/Queue/Value/QueuedEncounterProgress';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { EncounterPreviewFormatter } from '@/ViewModel/Encounter/List/EncounterPreviewFormatter';
import { LoadedEncounterPreview } from '@/ViewModel/Encounter/List/Value/LoadedEncounterPreview';
import { HomeFormatter } from '@/ViewModel/Home/HomeFormatter';
import { ModelInstallStatus } from '@/ViewModel/Model/Value/ModelInstallStatus';
import { ModelInstallSummary } from '@/ViewModel/Model/Value/ModelInstallSummary';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { AnalysisStageBuilder } from '@/ViewModel/Queue/AnalysisStageBuilder';
import { QueueFormatter } from '@/ViewModel/Queue/QueueFormatter';
import { SettingsFormatter } from '@/ViewModel/Settings/SettingsFormatter';
import { HomePresenter } from '@/ViewModel/Home/HomePresenter';
import type { HomePatientCardLoader } from '@/ViewModel/Home/HomePatientCardLoader';
import { HomeState } from '@/ViewModel/Home/HomeState';
import { HomePatientCardKind } from '@/ViewModel/Home/Value/HomePatientCardKind';
import { LoadedHomePatientCard } from '@/ViewModel/Home/Value/LoadedHomePatientCard';

dayjs.extend(utc);

const localization = new Localization();
const settingsFormatter = new SettingsFormatter(localization);
const homeFormatter = new HomeFormatter(localization, settingsFormatter);
const headingFormatter = new EncounterHeadingFormatter(localization);
const patientFormatter = new PatientFormatter(localization, headingFormatter);
const previewFormatter = new EncounterPreviewFormatter(localization, patientFormatter);
const queueFormatter = new QueueFormatter(localization, headingFormatter, new AnalysisStageBuilder(localization));
const presenter = new HomePresenter(homeFormatter, queueFormatter, previewFormatter, patientFormatter, headingFormatter);

const NOW_MS = dayjs.utc('2026-11-04T10:30:00Z').valueOf();

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const tick = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 0));
};

const ENCOUNTER = new Encounter({
    therapistId: 'therapist-1',
    uuid: 'enc-1',
    createdAt: dayjs.utc('2026-11-04T10:30:00Z'),
    totalDuration: 3_120_000,
});

const makeQueued = (runningStep: StepKey | null): QueuedEncounterProgress =>
    new QueuedEncounterProgress(
        ENCOUNTER,
        EncounterProgress.fromQueueItems([
                new QueueItem({ encounterId: 'enc-1', step: StepKey.Vad, cursorUnit: CursorUnit.Ms, status: QueueItemStatus.Completed }),
                new QueueItem({ encounterId: 'enc-1', step: StepKey.Asr, cursorUnit: CursorUnit.SegmentIndex }),
            ], new EncounterProgressInput(3_120_000, 4)),
        runningStep,
        EncounterReadiness.fromQueueItems([]),
    );

const makeState = (options: {
    recent?: readonly LoadedEncounterPreview[];
    card?: LoadedHomePatientCard | null;
    recentFailure?: boolean;
    cardFailure?: boolean;
    isRecordingBlocked?: boolean;
    isCharging?: boolean;
    availableDiskBytes?: number | null;
    queueContent?: QueueContent;
} = {}) => {
    const logger = makeLogger();
    const appRouter = { back: jest.fn(), open: jest.fn() };
    const deviceMonitor = {
        isCharging$: observable(options.isCharging ?? false),
        availableDiskBytes$: observable<number | null>(options.availableDiskBytes ?? null),
    };
    const modelInstall = {
        getInstallSummary: jest.fn(
            () => new ModelInstallSummary(ModelInstallStatus.Ready, 1_000, 1_000),
        ),
        ensureSetupComplete: jest.fn().mockResolvedValue(undefined),
        isRecordingBlocked: jest.fn(() => options.isRecordingBlocked ?? false),
    };
    const queue$ = observable(options.queueContent ?? QueueContent.EMPTY);
    const previewLoader = {
        loadRecent: options.recentFailure === true
            ? jest.fn().mockRejectedValue(new Error('recent failed'))
            : jest.fn().mockResolvedValue(options.recent ?? []),
    };
    const patientCardLoader = {
        load: options.cardFailure === true
            ? jest.fn().mockRejectedValue(new Error('card failed'))
            : jest.fn().mockResolvedValue(options.card ?? null),
    };
    let processingListener: ((nbJobs: number) => void) | null = null;
    const lifecycle = {
        onProcessingFinished: jest.fn((listener: (nbJobs: number) => void): (() => void) => {
            processingListener = listener;

            return () => {};
        }),
    };
    const state = new HomeState(
        logger,
        appRouter as unknown as AppRouter,
        { now: () => NOW_MS, sleep: jest.fn() } as unknown as Clock,
        deviceMonitor as unknown as DeviceMonitor,
        modelInstall as unknown as ModelInstallState,
        { queue$ } as unknown as QueueState,
        previewLoader as unknown as EncounterPreviewLoader,
        patientCardLoader as unknown as HomePatientCardLoader,
        lifecycle as unknown as PipelineLifecycle,
        presenter,
    );

    return {
        state,
        logger,
        appRouter,
        deviceMonitor,
        modelInstall,
        queue$,
        previewLoader,
        patientCardLoader,
        triggerProcessingFinished: (): void => processingListener?.(1),
    };
};

describe('HomeState navigation', () => {
    it('opens the transcription queue', () => {
        const { state, appRouter } = makeState();

        state.openQueue();

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.QUEUE);
    });

    it('opens the full encounters list', () => {
        const { state, appRouter } = makeState();

        state.openAllEncounters();

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.ENCOUNTERS);
    });

    it('opens the pre-encounter sheet once every required model is installed', () => {
        const { state, appRouter } = makeState();

        state.openPreEncounter();

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.PRE_ENCOUNTER);
    });

    it('keeps the pre-encounter sheet closed while the models are missing', () => {
        const { state, appRouter } = makeState({ isRecordingBlocked: true });

        state.openPreEncounter();

        expect(appRouter.open).not.toHaveBeenCalled();
    });

    it('opens the models page', () => {
        const { state, appRouter } = makeState();

        state.openModels();

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.MODELS);
    });

    it('opens the encounter sheet of a recent encounter', () => {
        const { state, appRouter } = makeState();

        state.openEncounter('enc-1');

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.ENCOUNTER, { encounterUuid: 'enc-1' });
    });

    it('opens the voice identification of an encounter', () => {
        const { state, appRouter } = makeState();

        state.openIdentification('enc-1');

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.IDENTIFICATION, { encounterUuid: 'enc-1' });
    });
});

describe('HomeState loading', () => {
    it('forwards the setup completion to the model installation', async () => {
        const { state, modelInstall } = makeState();

        await state.ensureSetupComplete();

        expect(modelInstall.ensureSetupComplete).toHaveBeenCalledTimes(1);
    });

    it('loads both feed lists at construction and publishes them in the view', async () => {
        const recent = new LoadedEncounterPreview('enc-1', dayjs.utc('2026-11-04T10:30:00Z'), 'The opening words');
        const card = new LoadedHomePatientCard(
            HomePatientCardKind.NewVoice,
            ENCOUNTER,
            'The first line.',
            new NamedPatient('patient-closest', 'The wolf man'),
        );
        const { state } = makeState({ recent: [recent], card });
        await tick();

        const view = state.view$.get();
        expect(view.recent).toHaveLength(1);
        expect(view.recent[0].id).toBe('enc-1');
        expect(view.recent[0].excerpt).toBe('The opening words');
        expect(view.patientCard?.kind).toBe(HomePatientCardKind.NewVoice);
        expect(view.patientCard?.closestPatientName).toBe('The wolf man');
        expect(view.dateLabel).toBe(homeFormatter.getDateLabel(NOW_MS));
    });

    it('keeps the feed empty and logs when the recent encounters read fails', async () => {
        const { state, logger } = makeState({ recentFailure: true });
        await tick();

        expect(state.recentEncounters$.get()).toEqual([]);
        expect(logger.error).toHaveBeenCalledWith('[HomeState] recent encounters failed', {
            message: 'recent failed',
        });
    });

    it('keeps the card empty and logs when the subject card read fails', async () => {
        const { state, logger } = makeState({ cardFailure: true });
        await tick();

        expect(state.patientCard$.get()).toBeNull();
        expect(logger.error).toHaveBeenCalledWith('[HomeState] subject card failed', {
            message: 'card failed',
        });
    });

    it('rereads both feed lists on a focus refresh', async () => {
        const { state, previewLoader, patientCardLoader } = makeState();
        await tick();
        previewLoader.loadRecent.mockClear();
        patientCardLoader.load.mockClear();

        await state.refreshFeed();

        expect(previewLoader.loadRecent).toHaveBeenCalledTimes(1);
        expect(patientCardLoader.load).toHaveBeenCalledTimes(1);
    });

    it('rereads both feed lists when a processing pass finishes', async () => {
        const { state, previewLoader, patientCardLoader, triggerProcessingFinished } = makeState();
        await tick();
        previewLoader.loadRecent.mockClear();
        patientCardLoader.load.mockClear();

        triggerProcessingFinished();
        await tick();

        expect(previewLoader.loadRecent).toHaveBeenCalledTimes(1);
        expect(patientCardLoader.load).toHaveBeenCalledTimes(1);
    });
});

describe('HomeState live view', () => {
    it('recomputes the running tile when the queue changes', async () => {
        const { state, queue$ } = makeState();
        await tick();
        expect(state.view$.get().runningPercent).toBeNull();

        const running = makeQueued(StepKey.Asr);
        queue$.set(new QueueContent(running, []));

        expect(state.view$.get().runningPercent).toBe(running.progress.getPercent());
    });

    it('recomputes the charging state when the device changes', async () => {
        const { state, deviceMonitor } = makeState();
        await tick();
        expect(state.view$.get().isCharging).toBe(false);

        deviceMonitor.isCharging$.set(true);

        expect(state.view$.get().isCharging).toBe(true);
    });

    it('counts the waiting encounters', async () => {
        const { state, queue$ } = makeState();
        await tick();

        queue$.set(new QueueContent(null, [makeQueued(null), makeQueued(null)]));

        expect(state.view$.get().nbWaitingEncounters).toBe(2);
    });

    it('adds the free disk space to the record hero when the device answers', async () => {
        const { state } = makeState({ availableDiskBytes: 43 * 1024 ** 3 });
        await tick();

        expect(state.view$.get().recordHero.detail).toContain(homeFormatter.getFreeSpace(43 * 1024 ** 3));
    });
});
