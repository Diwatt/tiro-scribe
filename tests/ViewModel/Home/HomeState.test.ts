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
import { EncounterProgress, EncounterProgressInput, EncounterReadiness, type Clock, type PipelineLifecycle, StepCompletion, type StepCompletionAnnouncer } from '@/Pipeline';
import type { DeviceMonitor } from '@/ViewModel/Device/DeviceMonitor';
import type { EncounterPreviewLoader } from '@/ViewModel/Encounter/List/EncounterPreviewLoader';
import type { ModelInstallState } from '@/ViewModel/ModelCatalog/ModelInstallState';
import type { QueueState } from '@/ViewModel/Queue/QueueState';
import { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import { QueuedEncounterProgress } from '@/ViewModel/Queue/Value/QueuedEncounterProgress';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { EncounterPreviewFormatter } from '@/ViewModel/Encounter/List/EncounterPreviewFormatter';
import { LoadedEncounterPreview } from '@/ViewModel/Encounter/List/Value/LoadedEncounterPreview';
import { HomeFormatter } from '@/ViewModel/Home/HomeFormatter';
import { ModelInstallStatus } from '@/ViewModel/ModelCatalog/Value/ModelInstallStatus';
import { ModelInstallSummary } from '@/ViewModel/ModelCatalog/Value/ModelInstallSummary';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { QueueFormatter } from '@/ViewModel/Queue/QueueFormatter';
import { SettingsFormatter } from '@/ViewModel/Settings/SettingsFormatter';
import { HomePresenter } from '@/ViewModel/Home/HomePresenter';
import type { HomePatientCardLoader } from '@/ViewModel/Home/HomePatientCardLoader';
import { HomeState } from '@/ViewModel/Home/HomeState';
import { FeedSourceCollection } from '@/ViewModel/Home/Value/FeedSourceCollection';
import { HomePatientCardKind } from '@/ViewModel/Home/Value/HomePatientCardKind';
import { LoadedHomePatientCard } from '@/ViewModel/Home/Value/LoadedHomePatientCard';

dayjs.extend(utc);

const localization = new Localization();
const settingsFormatter = new SettingsFormatter(localization);
const homeFormatter = new HomeFormatter(localization, settingsFormatter);
const headingFormatter = new EncounterHeadingFormatter(localization);
const patientFormatter = new PatientFormatter(localization, headingFormatter);
const previewFormatter = new EncounterPreviewFormatter(localization, patientFormatter);
const queueFormatter = new QueueFormatter(localization, headingFormatter);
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

const makeReadableQueued = (): QueuedEncounterProgress =>
    new QueuedEncounterProgress(
        ENCOUNTER,
        EncounterProgress.fromQueueItems([], new EncounterProgressInput(3_120_000, 4)),
        null,
        EncounterReadiness.fromQueueItems([
            new QueueItem({
                encounterId: 'enc-1',
                step: StepKey.Asr,
                cursorUnit: CursorUnit.SegmentIndex,
                status: QueueItemStatus.Completed,
            }),
            new QueueItem({
                encounterId: 'enc-1',
                step: StepKey.SpeakerAttribution,
                cursorUnit: CursorUnit.SegmentIndex,
                status: QueueItemStatus.Completed,
            }),
        ]),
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
    const processingListeners = new Set<(nbJobs: number) => void>();
    const lifecycle = {
        onProcessingFinished: jest.fn((listener: (nbJobs: number) => void): (() => void) => {
            processingListeners.add(listener);

            return () => {
                processingListeners.delete(listener);
            };
        }),
    };
    const stepListeners = new Set<(completion: StepCompletion) => void>();
    const stepCompletionAnnouncer = {
        onStepCompleted: jest.fn((listener: (completion: StepCompletion) => void): (() => void) => {
            stepListeners.add(listener);

            return () => {
                stepListeners.delete(listener);
            };
        }),
    };
    const state = new HomeState(
        logger,
        appRouter as unknown as AppRouter,
        { now: () => NOW_MS, sleep: jest.fn() } as unknown as Clock,
        deviceMonitor as unknown as DeviceMonitor,
        modelInstall as unknown as ModelInstallState,
        new FeedSourceCollection(
            previewLoader as unknown as EncounterPreviewLoader,
            patientCardLoader as unknown as HomePatientCardLoader,
            { queue$ } as unknown as QueueState,
            lifecycle as unknown as PipelineLifecycle,
            stepCompletionAnnouncer as unknown as StepCompletionAnnouncer,
        ),
        presenter,
    );
    const stopFollowing = state.followPipeline();

    return {
        state,
        logger,
        appRouter,
        deviceMonitor,
        modelInstall,
        queue$,
        previewLoader,
        patientCardLoader,
        stopFollowing,
        announceStep: (step: StepKey): void => {
            const completion = new StepCompletion('enc-1', step);
            for (const listener of [...stepListeners]) {
                listener(completion);
            }
        },
        triggerProcessingFinished: (): void => {
            for (const listener of [...processingListeners]) {
                listener(1);
            }
        },
    };
};

describe('HomeState navigation', () => {
    it('opens the transcription queue', () => {
        const { state, appRouter } = makeState();

        state.openQueue();

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.QUEUE);
    });

    it('opens the follow-up of the running encounter', () => {
        const { state, appRouter } = makeState({ queueContent: new QueueContent(makeQueued(StepKey.Asr), []) });

        state.openRunningEncounter();

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.ANALYSIS, { encounterUuid: 'enc-1' });
    });

    it('opens nothing when the running encounter has just finished', () => {
        const { state, appRouter } = makeState();

        state.openRunningEncounter();

        expect(appRouter.open).not.toHaveBeenCalled();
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

    it('rereads both feed lists when a queued encounter becomes readable', async () => {
        const { state, previewLoader, patientCardLoader, queue$ } = makeState();
        await tick();
        queue$.set(new QueueContent(makeQueued(StepKey.Asr), []));
        await tick();
        previewLoader.loadRecent.mockClear();
        patientCardLoader.load.mockClear();

        queue$.set(new QueueContent(makeReadableQueued(), []));
        await tick();

        expect(previewLoader.loadRecent).toHaveBeenCalledTimes(1);
        expect(patientCardLoader.load).toHaveBeenCalledTimes(1);
        expect(state.recentEncounters$.get()).toEqual([]);
    });

    it('rereads the feed when a finished encounter leaves the queue', async () => {
        const { state, previewLoader, queue$ } = makeState();
        await tick();
        queue$.set(new QueueContent(makeReadableQueued(), []));
        await tick();
        previewLoader.loadRecent.mockClear();

        queue$.set(QueueContent.EMPTY);
        await tick();

        expect(previewLoader.loadRecent).toHaveBeenCalledTimes(1);
    });

    it('leaves the feed alone while the queue only advances the running step', async () => {
        const { state, previewLoader, queue$ } = makeState();
        await tick();
        queue$.set(new QueueContent(makeQueued(StepKey.Asr), []));
        await tick();
        previewLoader.loadRecent.mockClear();

        queue$.set(new QueueContent(makeQueued(StepKey.Prosody), []));
        await tick();

        expect(previewLoader.loadRecent).not.toHaveBeenCalled();
        expect(state.recentEncounters$.get()).toEqual([]);
    });
});

describe('HomeState live view', () => {
    it('recomputes the running tile when the queue changes', async () => {
        const { state, queue$ } = makeState();
        await tick();
        expect(state.view$.get().queue.runningPercent).toBeNull();

        const running = makeQueued(StepKey.Asr);
        queue$.set(new QueueContent(running, []));

        expect(state.view$.get().queue.runningPercent).toBe(running.progress.getPercent());
    });

    it('recomputes the charging state when the device changes', async () => {
        const { state, deviceMonitor } = makeState();
        await tick();
        expect(state.view$.get().queue.isCharging).toBe(false);

        deviceMonitor.isCharging$.set(true);

        expect(state.view$.get().queue.isCharging).toBe(true);
    });

    it('counts the waiting encounters', async () => {
        const { state, queue$ } = makeState();
        await tick();

        queue$.set(new QueueContent(null, [makeQueued(null), makeQueued(null)]));

        expect(state.view$.get().queue.nbWaiting).toBe(2);
    });

    it('adds the free disk space to the record hero when the device answers', async () => {
        const { state } = makeState({ availableDiskBytes: 43 * 1024 ** 3 });
        await tick();

        expect(state.view$.get().recordHero.detail).toContain(homeFormatter.getFreeSpace(43 * 1024 ** 3));
    });
});

describe('HomeState pipeline following', () => {
    const newVoiceCard = (): LoadedHomePatientCard =>
        new LoadedHomePatientCard(HomePatientCardKind.NewVoice, ENCOUNTER, 'The first line.', null);

    it.each([StepKey.Asr, StepKey.SpeakerAttribution, StepKey.Prosody, StepKey.EncounterSummary])(
        'rereads the feed when %s completes',
        async (step) => {
            const { previewLoader, patientCardLoader, announceStep } = makeState();
            await tick();
            previewLoader.loadRecent.mockClear();
            patientCardLoader.load.mockClear();

            announceStep(step);
            await tick();

            expect(previewLoader.loadRecent).toHaveBeenCalledTimes(1);
            expect(patientCardLoader.load).toHaveBeenCalledTimes(1);
        },
    );

    it.each([StepKey.Vad, StepKey.AsrSegmentPlanning, StepKey.EmbeddingIndex])(
        'leaves the feed alone when %s completes',
        async (step) => {
            const { previewLoader, patientCardLoader, announceStep } = makeState();
            await tick();
            previewLoader.loadRecent.mockClear();
            patientCardLoader.load.mockClear();

            announceStep(step);
            await tick();

            expect(previewLoader.loadRecent).not.toHaveBeenCalled();
            expect(patientCardLoader.load).not.toHaveBeenCalled();
        },
    );

    it('shows the new-subject card as soon as the speaker attribution completes', async () => {
        const { state, appRouter, patientCardLoader, announceStep } = makeState();
        await tick();
        expect(state.patientCard$.get()).toBeNull();
        const card = newVoiceCard();
        patientCardLoader.load.mockResolvedValue(card);

        announceStep(StepKey.SpeakerAttribution);
        await tick();

        expect(state.patientCard$.get()).toBe(card);
        expect(state.view$.get().patientCard?.kind).toBe(HomePatientCardKind.NewVoice);
        expect(appRouter.open).not.toHaveBeenCalled();
    });

    it('rereads the card excerpt once the summary completes', async () => {
        const { state, patientCardLoader, announceStep } = makeState();
        await tick();
        patientCardLoader.load.mockResolvedValue(newVoiceCard());
        announceStep(StepKey.SpeakerAttribution);
        await tick();
        const summaryCard = new LoadedHomePatientCard(
            HomePatientCardKind.NewVoice,
            ENCOUNTER,
            'The summary opening line.',
            null,
        );
        patientCardLoader.load.mockResolvedValue(summaryCard);

        announceStep(StepKey.EncounterSummary);
        await tick();

        expect(state.patientCard$.get()?.excerpt).toBe('The summary opening line.');
        expect(state.view$.get().patientCard?.excerpt).toBe('The summary opening line.');
    });

    it('stops following the pipeline once the screen is left', async () => {
        const { state, appRouter, patientCardLoader, previewLoader, stopFollowing, announceStep } = makeState();
        await tick();
        stopFollowing();
        previewLoader.loadRecent.mockClear();
        const card = newVoiceCard();
        patientCardLoader.load.mockResolvedValue(card);

        announceStep(StepKey.SpeakerAttribution);
        await tick();

        expect(previewLoader.loadRecent).not.toHaveBeenCalled();
        expect(state.patientCard$.get()).toBeNull();
        expect(appRouter.open).not.toHaveBeenCalled();

        const stopAgain = state.followPipeline();
        await tick();

        expect(previewLoader.loadRecent).not.toHaveBeenCalled();

        announceStep(StepKey.SpeakerAttribution);
        await tick();

        expect(previewLoader.loadRecent).toHaveBeenCalledTimes(1);
        expect(state.patientCard$.get()).toBe(card);
        expect(appRouter.open).not.toHaveBeenCalled();
        stopAgain();
    });

    it('replaces its subscription instead of doubling it', async () => {
        const { state, previewLoader, announceStep } = makeState();
        await tick();
        const stop = state.followPipeline();
        previewLoader.loadRecent.mockClear();

        announceStep(StepKey.Asr);
        await tick();

        expect(previewLoader.loadRecent).toHaveBeenCalledTimes(1);
        stop();
        stop();
    });

    it('coalesces the events landing during a read into one extra read', async () => {
        const { previewLoader, announceStep } = makeState();
        await tick();
        previewLoader.loadRecent.mockClear();
        let resolveRead: (sources: LoadedEncounterPreview[]) => void = () => {};
        previewLoader.loadRecent.mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    resolveRead = resolve;
                }),
        );

        announceStep(StepKey.Asr);
        await tick();
        announceStep(StepKey.Prosody);
        announceStep(StepKey.EncounterSummary);
        resolveRead([]);
        await tick();
        await tick();

        expect(previewLoader.loadRecent).toHaveBeenCalledTimes(2);
    });

    it('publishes nothing anew when a reread brings the same rows and card', async () => {
        const recent = [new LoadedEncounterPreview('enc-1', dayjs.utc('2026-11-04T10:30:00Z'), 'The opening words')];
        const card = newVoiceCard();
        const { state, announceStep } = makeState({ recent, card });
        await tick();
        const previews = state.recentEncounters$.get();
        const publishedCard = state.patientCard$.get();

        announceStep(StepKey.Prosody);
        await tick();
        await tick();

        expect(state.recentEncounters$.get()).toBe(previews);
        expect(state.patientCard$.get()).toBe(publishedCard);
    });

    it('drops the card on the next reread once the subject is handled', async () => {
        const card = newVoiceCard();
        const { state, patientCardLoader, announceStep } = makeState({ card });
        await tick();
        expect(state.patientCard$.get()).toBe(card);
        patientCardLoader.load.mockResolvedValue(null);

        announceStep(StepKey.EncounterSummary);
        await tick();

        expect(state.patientCard$.get()).toBeNull();
    });
});
