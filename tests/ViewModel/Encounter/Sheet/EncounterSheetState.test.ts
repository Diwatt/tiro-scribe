jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import type { AppLogger } from '@/Core/AppLogger';
import type { AppRouter } from '@/Core/AppRouter';
import {
    Encounter,
    EncounterSummary,
    Patient,
    QueueItem,
    QueueItemStatus,
    SpeakerAttribution,
    SpeechTurn,
    StepKey,
    Transcription,
} from '@/Entity';
import { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { Localization } from '@/Localization';
import { RoutePath } from '@/Navigation';
import { type EncryptedAudioPresence, EncounterProgress, EncounterProgressInput, EncounterReadiness, PipelineActivityReading } from '@/Pipeline';
import type {
    EncounterProsodyComparator,
    EncounterProsodyComparison,
    PipelineActivity,
    PipelineLifecycle,
    VoiceHistory,
    VoiceHistoryLoader,
} from '@/Pipeline';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { PatientRepository } from '@/Repository/PatientRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { FailureNotifier } from '@/Service/FailureNotifier';
import { PatientConfirmationReader } from '@/Service/PatientConfirmationReader';
import { PatientIdentityReader } from '@/Service/PatientIdentityReader';
import { EncounterSheetLoader } from '@/ViewModel/Encounter/Sheet/EncounterSheetLoader';
import { RepositoryCollection } from '@/ViewModel/Encounter/Sheet/Value/RepositoryCollection';
import { SummaryRequester } from '@/ViewModel/Encounter/Sheet/SummaryRequester';
import type { QueueState } from '@/ViewModel/Queue/QueueState';
import { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import { QueuedEncounterProgress } from '@/ViewModel/Queue/Value/QueuedEncounterProgress';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import {
    ProgressLineAction,
    ProgressLine,
    ProgressLineKind,
} from '@/ViewModel/Encounter/Sheet/Value/ProgressLine';
import { ProgressLineFormatter } from '@/ViewModel/Encounter/Sheet/ProgressLineFormatter';
import { SummaryFormatter } from '@/ViewModel/Encounter/Sheet/SummaryFormatter';
import { TranscriptFormatter } from '@/ViewModel/Encounter/Sheet/TranscriptFormatter';
import { EncounterTab } from '@/ViewModel/Encounter/Sheet/Value/EncounterTab';
import { TurnTimingResolver } from '@/ViewModel/Encounter/Sheet/TurnTimingResolver';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { EarlierEncounterFormatter } from '@/ViewModel/Voice/History/EarlierEncounterFormatter';
import { EarlierValueComparator } from '@/ViewModel/Voice/History/EarlierValueComparator';
import { VoiceTabPresenter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceTabPresenter';
import { ChangeRanker } from '@/ViewModel/Encounter/Sheet/Voice/ChangeRanker';
import { EncounterSheetPresenter } from '@/ViewModel/Encounter/Sheet/EncounterSheetPresenter';
import { FormatterCollection } from '@/ViewModel/Encounter/Sheet/Value/FormatterCollection';
import { PipelineWatchCollection } from '@/ViewModel/Encounter/Sheet/Value/PipelineWatchCollection';
import { EncounterSheetState } from '@/ViewModel/Encounter/Sheet/EncounterSheetState';
import { ScreenLoadVerdict } from '@/ViewModel/ScreenLoad/ScreenLoadVerdict';
import { VoiceHistoryPresenter } from '@/ViewModel/Voice/History/VoiceHistoryPresenter';

dayjs.extend(utc);

const mockLogger = {
    debug: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
} as unknown as AppLogger;

const localization = new Localization();
const headingFormatter = new EncounterHeadingFormatter(localization);
const patientFormatter = new PatientFormatter(localization, headingFormatter);
const presenter = new EncounterSheetPresenter(
    localization,
    new FormatterCollection(
        headingFormatter,
        new TranscriptFormatter(localization, new TurnTimingResolver()),
        new ProgressLineFormatter(localization),
        new SummaryFormatter(localization),
        patientFormatter,
    ),
    new VoiceHistoryPresenter(
    localization,
    patientFormatter,
    new EarlierEncounterFormatter(localization),
    new EarlierValueComparator(),
),
    new VoiceTabPresenter(
        localization,
        new EarlierEncounterFormatter(localization),
        new EarlierValueComparator(),
        new ChangeRanker(),
    ),
);

const encounterRepositoryMock = {
    findOne: jest.fn(),
    findTranscription: jest.fn(),
    findEncounterSummary: jest.fn(async (): Promise<EncounterSummary | null> => null),
    findByPatient: jest.fn(async (): Promise<Encounter[]> => []),
    getRankForPatient: jest.fn(async (): Promise<number> => 1),
};

const patientRepositoryMock = {
    findOne: jest.fn(async (): Promise<Patient | null> => null),
    getCreationRank: jest.fn(async (): Promise<number | null> => null),
};

const queueItemRepositoryMock = {
    findByEncounter: jest.fn(),
    findByEncounterAndStep: jest.fn(),
    persist: jest.fn(),
};

const prosodyComparatorMock = {
    compare: jest.fn(
        async (): Promise<EncounterProsodyComparison> => ({ measures: [] }) as unknown as EncounterProsodyComparison,
    ),
};

const voiceHistoryLoaderMock = {
    load: jest.fn(async (): Promise<VoiceHistory> => ({}) as unknown as VoiceHistory),
};

let processingFinishedListener: ((nbJobs: number) => void) | null = null;
let unsubscribeProcessingFinished: jest.Mock | null = null;

const pipelineLifecycleMock = (): PipelineLifecycle =>
    ({
        onProcessingFinished: jest.fn((listener: (nbJobs: number) => void): (() => void) => {
            processingFinishedListener = listener;
            unsubscribeProcessingFinished = jest.fn(() => {
                processingFinishedListener = null;
            });

            return unsubscribeProcessingFinished;
        }),
        requestProcessing: jest.fn(),
    }) as unknown as PipelineLifecycle;

const queueStateMock = () => ({
    queue$: {
        get: jest.fn(() => QueueContent.EMPTY),
        onChange: jest.fn(() => jest.fn()),
    },
});

const pipelineActivityMock = () => ({
    getReading: jest.fn(() => PipelineActivityReading.initial()),
    subscribe: jest.fn(() => jest.fn()),
});

const encryptedAudioPresenceMock = (isAudioDestroyed = false) => ({
    isAudioDestroyed: jest.fn(() => isAudioDestroyed),
});

const tick = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 0));
};

const ENCOUNTER_UUID = '11111111-2222-3333-4444-555555555555';
const OTHER_ENCOUNTER_UUID = '99999999-8888-7777-6666-555555555555';

const queuedOf = (encounterUuid: string, isAsrDone: boolean): QueuedEncounterProgress => {
    const items = [
        new QueueItem({
            encounterId: encounterUuid,
            step: StepKey.Vad,
            cursorUnit: CursorUnit.Ms,
            status: QueueItemStatus.Completed,
        }),
        new QueueItem({
            encounterId: encounterUuid,
            step: StepKey.Asr,
            cursorUnit: CursorUnit.SegmentIndex,
            status: isAsrDone ? QueueItemStatus.Completed : QueueItemStatus.Pending,
        }),
    ];

    return new QueuedEncounterProgress(
        new Encounter({
            therapistId: 'therapist-1',
            uuid: encounterUuid,
            createdAt: dayjs.utc('2026-11-04T10:30:00.000Z'),
            totalDuration: 3_120_000,
        }),
        EncounterProgress.fromQueueItems(items, new EncounterProgressInput(3_120_000, 0)),
        null,
        EncounterReadiness.fromQueueItems(items),
    );
};

const makeEncounter = (patientId: string | null = null): Encounter =>
    new Encounter({
        therapistId: 'therapist-1',
        uuid: ENCOUNTER_UUID,
        patientId,
        createdAt: dayjs.utc('2026-11-04T10:30:00.000Z'),
        totalDuration: 3_120_000,
    });

const makeSpeechTurn = (speakerLabel: string, startTimeMs: number, text: string): SpeechTurn =>
    new SpeechTurn(`turn-${startTimeMs}`, startTimeMs, startTimeMs + 1_500, text, 0.9, new SpeakerAttribution(speakerLabel));

const appRouterMock = {
    back: jest.fn(),
    backOrHome: jest.fn(),
    open: jest.fn(),
};
const failureNoticeMock = { notify: jest.fn() };

const buildState = (
    options: {
        queueState?: unknown;
        encryptedAudioPresence?: unknown;
        pipelineActivity?: unknown;
    } = {},
): EncounterSheetState => {
    const pipelineLifecycle = pipelineLifecycleMock();
    const identityReader = new PatientIdentityReader(patientRepositoryMock as unknown as PatientRepository);
    const confirmationReader = new PatientConfirmationReader(
        encounterRepositoryMock as unknown as EncounterRepository,
        patientRepositoryMock as unknown as PatientRepository,
        identityReader,
    );
    const loader = new EncounterSheetLoader(
        mockLogger,
        new RepositoryCollection(
            encounterRepositoryMock as unknown as EncounterRepository,
            patientRepositoryMock as unknown as PatientRepository,
            queueItemRepositoryMock as unknown as QueueItemRepository,
        ),
        prosodyComparatorMock as unknown as EncounterProsodyComparator,
        voiceHistoryLoaderMock as unknown as VoiceHistoryLoader,
        (options.encryptedAudioPresence ?? encryptedAudioPresenceMock()) as unknown as EncryptedAudioPresence,
        confirmationReader,
        identityReader,
    );
    const summaryRequest = new SummaryRequester(
        encounterRepositoryMock as unknown as EncounterRepository,
        queueItemRepositoryMock as unknown as QueueItemRepository,
        pipelineLifecycle,
    );

    return new EncounterSheetState(
        mockLogger,
        appRouterMock as unknown as AppRouter,
        failureNoticeMock as unknown as FailureNotifier,
        loader,
        summaryRequest,
        new PipelineWatchCollection(
            (options.queueState ?? queueStateMock()) as QueueState,
            (options.pipelineActivity ?? pipelineActivityMock()) as unknown as PipelineActivity,
            pipelineLifecycle,
        ),
        presenter,
    );
};

const viewOf = (state: EncounterSheetState) => {
    const load = state.view$.get();
    if (load.verdict !== ScreenLoadVerdict.Ready) {
        throw new Error('The encounter sheet is not ready');
    }

    return load.view;
};

const loadDefault = async (state: EncounterSheetState, focusStartMs?: number): Promise<void> => {
    encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
    encounterRepositoryMock.findTranscription.mockResolvedValue(null);
    queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);

    await state.load(ENCOUNTER_UUID, focusStartMs);
};

describe('EncounterSheetState', () => {
    beforeEach(() => {
        processingFinishedListener = null;
        unsubscribeProcessingFinished = null;
        prosodyComparatorMock.compare.mockRejectedValue(new Error('no prosody'));
        failureNoticeMock.notify.mockClear();
        appRouterMock.backOrHome.mockClear();
        appRouterMock.back.mockClear();
        appRouterMock.open.mockClear();
        (mockLogger.error as jest.Mock).mockClear();
        (mockLogger.warn as jest.Mock).mockClear();
        (mockLogger.debug as jest.Mock).mockClear();
    });

    describe('load', () => {
        it('starts loading and publishes the ready view built by the presenter', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscription.mockResolvedValue(
                new Transcription({
                    encounterId: ENCOUNTER_UUID,
                    speechTurns: [makeSpeechTurn('therapist', 134_000, 'How has the week been?')],
                }),
            );
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            const state = buildState();

            expect(state.view$.get().verdict).toBe(ScreenLoadVerdict.Loading);
            await state.load(ENCOUNTER_UUID);

            const view = viewOf(state);
            expect(encounterRepositoryMock.findOne).toHaveBeenCalledWith({ uuid: ENCOUNTER_UUID });
            expect(view.heading.patient.patientName).toBe(localization.getLL().encounterScreen.defaultPatientName());
            expect(view.heading.title).toBe(headingFormatter.getTitle(makeEncounter().getCreatedAt()));
            expect(view.heading.duration).toBe(headingFormatter.getDuration(3_120_000));
            expect(view.transcriptTab.lines).toHaveLength(1);
        });

        it('focuses the transcript line of the passage time', async () => {
            const state = buildState();
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscription.mockResolvedValue(
                new Transcription({
                    encounterId: ENCOUNTER_UUID,
                    speechTurns: [
                        makeSpeechTurn('patient', 0, 'Rather better.'),
                        makeSpeechTurn('therapist', 10_000, 'Good.'),
                    ],
                }),
            );
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);

            await state.load(ENCOUNTER_UUID, 10_000);

            expect(viewOf(state).transcriptTab.focusLineId).toBe('turn-10000');
        });

        it('rereads the encounter when a processing pass finished', async () => {
            const state = buildState();
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Vad, status: QueueItemStatus.Completed }),
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Asr, status: QueueItemStatus.Pending }),
            ]);
            await loadDefault(state);
            expect(viewOf(state).transcriptTab.lines).toHaveLength(0);

            encounterRepositoryMock.findTranscription.mockResolvedValue(
                new Transcription({
                    encounterId: ENCOUNTER_UUID,
                    speechTurns: [makeSpeechTurn('patient', 0, 'Rather better.')],
                }),
            );
            processingFinishedListener?.(0);
            await tick();

            expect(viewOf(state).transcriptTab.lines).toHaveLength(1);
        });

        it('rereads the encounter when its own queue entry changes', async () => {
            const queueListeners: Array<() => void> = [];
            let queueContent = new QueueContent(queuedOf(ENCOUNTER_UUID, false), []);
            const queueState = {
                queue$: {
                    get: jest.fn(() => queueContent),
                    onChange: jest.fn((listener: () => void) => {
                        queueListeners.push(listener);

                        return jest.fn();
                    }),
                },
            };
            const state = buildState({ queueState });
            await loadDefault(state);
            expect(viewOf(state).voiceTab.notReady).toBe(localization.getLL().encounterScreen.tabNotReady());

            queueItemRepositoryMock.findByEncounter.mockResolvedValue([
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Asr, status: QueueItemStatus.Completed }),
                new QueueItem({
                    encounterId: ENCOUNTER_UUID,
                    step: StepKey.SpeakerAttribution,
                    status: QueueItemStatus.Completed,
                }),
            ]);
            queueContent = QueueContent.EMPTY;
            queueListeners[0]?.();
            await tick();

            expect(viewOf(state).voiceTab.notReady).not.toBeNull();
        });

        it('keeps the encounter untouched when the queue moves for another encounter', async () => {
            const queueListeners: Array<() => void> = [];
            let queueContent = new QueueContent(queuedOf(OTHER_ENCOUNTER_UUID, false), []);
            const queueState = {
                queue$: {
                    get: jest.fn(() => queueContent),
                    onChange: jest.fn((listener: () => void) => {
                        queueListeners.push(listener);

                        return jest.fn();
                    }),
                },
            };
            const state = buildState({ queueState });
            await loadDefault(state);
            encounterRepositoryMock.findOne.mockClear();
            (mockLogger.debug as jest.Mock).mockClear();

            queueContent = new QueueContent(queuedOf(OTHER_ENCOUNTER_UUID, true), []);
            queueListeners[0]?.();
            await tick();

            expect(encounterRepositoryMock.findOne).not.toHaveBeenCalled();
            expect(mockLogger.debug).not.toHaveBeenCalledWith('[EncounterSheetState] loaded', expect.anything());
        });

        it('republishes the view when the device state changes', async () => {
            const activity = pipelineActivityMock();
            const state = buildState({ pipelineActivity: activity });
            await loadDefault(state);
            const before = viewOf(state);

            const listeners = (activity.subscribe as jest.Mock).mock.calls.map((call) => call[0] as () => void);
            listeners.forEach((listener) => listener());

            expect(viewOf(state)).not.toBe(before);
        });

        it('leaves the screen with a notice when the encounter no longer exists', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(null);
            const state = buildState();

            await state.load(ENCOUNTER_UUID);

            expect(failureNoticeMock.notify).toHaveBeenCalledTimes(1);
            expect(appRouterMock.backOrHome).toHaveBeenCalledTimes(1);
            expect(state.view$.get().verdict).toBe(ScreenLoadVerdict.Failed);
            expect(processingFinishedListener).toBeNull();
        });

        it('logs a repository failure, shows the global notice and leaves the screen', async () => {
            encounterRepositoryMock.findOne.mockRejectedValue(new Error('disk failure'));
            const state = buildState();

            await state.load(ENCOUNTER_UUID);

            expect(mockLogger.error).toHaveBeenCalledWith('[EncounterSheetState] load failed', {
                uuid: ENCOUNTER_UUID,
                message: 'disk failure',
            });
            expect(failureNoticeMock.notify).toHaveBeenCalledTimes(1);
            expect(appRouterMock.backOrHome).toHaveBeenCalledTimes(1);
            expect(state.view$.get().verdict).toBe(ScreenLoadVerdict.Failed);
        });

        it('retries the last loaded encounter with its passage time', async () => {
            const state = buildState();
            await loadDefault(state, 10_000);
            encounterRepositoryMock.findOne.mockClear();

            await state.retry();

            expect(encounterRepositoryMock.findOne).toHaveBeenCalledWith({ uuid: ENCOUNTER_UUID });
        });

        it('does nothing when retrying before any load', async () => {
            const state = buildState();

            await state.retry();

            expect(encounterRepositoryMock.findOne).not.toHaveBeenCalled();
        });

        it('dispose stops listening to the pipeline', async () => {
            const state = buildState();
            await loadDefault(state);
            expect(processingFinishedListener).not.toBeNull();

            state.dispose();

            expect(unsubscribeProcessingFinished).toHaveBeenCalled();
            expect(processingFinishedListener).toBeNull();
        });

        it('dispose stops listening to the queue and the device state', async () => {
            const stopQueue = jest.fn();
            const stopActivity = jest.fn();
            const queueState = {
                queue$: { get: jest.fn(() => QueueContent.EMPTY), onChange: jest.fn(() => stopQueue) },
            };
            const pipelineActivity = {
                getReading: jest.fn(() => PipelineActivityReading.initial()),
                subscribe: jest.fn(() => stopActivity),
            };
            const state = buildState({ queueState, pipelineActivity });
            await loadDefault(state);

            state.dispose();

            expect(stopQueue).toHaveBeenCalled();
            expect(stopActivity).toHaveBeenCalled();
        });
    });

    describe('tabs', () => {
        it('selects a tab and closes the opened voice change', () => {
            const state = buildState();

            state.selectVoiceKind(1 as never);
            state.selectTab(EncounterTab.Voice);

            expect(state.selectedTab$.get()).toBe(EncounterTab.Voice);
            expect(state.selectedVoiceKind$.get()).toBeNull();
        });

        it('keeps the selected voice change until it is closed', () => {
            const state = buildState();

            state.selectVoiceKind(1 as never);
            state.closeVoiceChange();

            expect(state.selectedVoiceKind$.get()).toBeNull();
        });

        it('opens the transcription on the first counted moment', async () => {
            const state = buildState();
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscription.mockResolvedValue(
                new Transcription({
                    encounterId: ENCOUNTER_UUID,
                    speechTurns: [
                        makeSpeechTurn('patient', 0, 'Rather better.'),
                        makeSpeechTurn('therapist', 10_000, 'Good.'),
                    ],
                }),
            );
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            await state.load(ENCOUNTER_UUID);
            state.selectTab(EncounterTab.Voice);

            state.openVoiceMoment(10_000);

            expect(state.selectedTab$.get()).toBe(EncounterTab.Transcript);
            expect(viewOf(state).transcriptTab.focusLineId).toBe('turn-10000');
        });

        it('keeps the moment switch silent before any load', () => {
            const state = buildState();
            state.selectTab(EncounterTab.Voice);

            state.openVoiceMoment(4_000);

            expect(state.selectedTab$.get()).toBe(EncounterTab.Transcript);
            expect(state.view$.get().verdict).toBe(ScreenLoadVerdict.Loading);
        });
    });

    describe('navigation', () => {
        beforeEach(() => {
            appRouterMock.back.mockClear();
            appRouterMock.open.mockClear();
        });

        it('goes back on demand', () => {
            buildState().goBack();

            expect(appRouterMock.back).toHaveBeenCalledTimes(1);
        });

        it('opens the export sheet of the loaded encounter', async () => {
            const state = buildState();
            await loadDefault(state);

            state.openExport();

            expect(appRouterMock.open).toHaveBeenCalledWith(RoutePath.ENCOUNTER_EXPORT, {
                encounterUuid: ENCOUNTER_UUID,
            });
        });

        it('opens nothing for the export before any load', () => {
            buildState().openExport();

            expect(appRouterMock.open).not.toHaveBeenCalled();
        });

        it('opens the voice identification from a confirm-voice line', async () => {
            const state = buildState();
            await loadDefault(state);

            state.openProgressLine(
                new ProgressLine(
                    ProgressLineKind.ConfirmVoice,
                    'Whose voice is this?',
                    null,
                    ProgressLineAction.OpenIdentification,
                ),
            );

            expect(appRouterMock.open).toHaveBeenCalledWith(RoutePath.IDENTIFICATION, {
                encounterUuid: ENCOUNTER_UUID,
            });
        });

        it('opens the analysis follow-up from the other lines', async () => {
            const state = buildState();
            await loadDefault(state);

            state.openProgressLine(new ProgressLine(ProgressLineKind.Running, 'Analysis in progress'));

            expect(appRouterMock.open).toHaveBeenCalledWith(RoutePath.ANALYSIS, { encounterUuid: ENCOUNTER_UUID });
        });

        it('opens the voice history of the encounter patient', async () => {
            const state = buildState();
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter('patient-1'));
            encounterRepositoryMock.findTranscription.mockResolvedValue(null);
            patientRepositoryMock.findOne.mockResolvedValueOnce(new Patient({ uuid: 'patient-1' }));
            patientRepositoryMock.getCreationRank.mockResolvedValueOnce(1);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            await state.load(ENCOUNTER_UUID);

            state.openVoiceHistory();

            expect(appRouterMock.open).toHaveBeenCalledWith(RoutePath.VOICE_HISTORY, {
                patientUuid: 'patient-1',
                encounterId: ENCOUNTER_UUID,
            });
        });

        it('opens no voice history while no patient is attached', async () => {
            const state = buildState();
            await loadDefault(state);

            state.openVoiceHistory();

            expect(appRouterMock.open).not.toHaveBeenCalled();
        });

        it('opens the patient sheet of the attached subject', async () => {
            const state = buildState();
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter('patient-1'));
            encounterRepositoryMock.findTranscription.mockResolvedValue(null);
            patientRepositoryMock.findOne.mockResolvedValueOnce(new Patient({ uuid: 'patient-1' }));
            patientRepositoryMock.getCreationRank.mockResolvedValueOnce(1);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            await state.load(ENCOUNTER_UUID);

            state.openPatient();

            expect(appRouterMock.open).toHaveBeenCalledWith(RoutePath.PATIENT, { patientUuid: 'patient-1' });
        });

        it('opens no patient sheet while no patient is attached', async () => {
            const state = buildState();
            await loadDefault(state);

            state.openPatient();

            expect(appRouterMock.open).not.toHaveBeenCalled();
        });

        it('opens the notes of the encounter', async () => {
            const state = buildState();
            await loadDefault(state);

            state.openNotes();

            expect(appRouterMock.open).toHaveBeenCalledWith(RoutePath.ENCOUNTER_NOTE, { encounterUuid: ENCOUNTER_UUID });
        });
    });

    describe('requestSummaryNow', () => {
        it('does nothing before any load', async () => {
            const state = buildState();

            await state.requestSummaryNow();

            expect(queueItemRepositoryMock.persist).not.toHaveBeenCalled();
        });

        it('creates the missing summary item with the Now pace and wakes the loop', async () => {
            queueItemRepositoryMock.findByEncounterAndStep.mockResolvedValue(null);
            const state = buildState();
            await loadDefault(state);

            await state.requestSummaryNow();

            expect(queueItemRepositoryMock.persist).toHaveBeenCalledTimes(1);
            const item = queueItemRepositoryMock.persist.mock.calls[0][0] as QueueItem;
            expect(item.getStep()).toBe(StepKey.EncounterSummary);
            expect(item.getExecutionMode()).toBe(ExecutionMode.Now);
        });

        it('logs a summary demand failure and shows the global notice', async () => {
            queueItemRepositoryMock.findByEncounterAndStep.mockResolvedValue(null);
            queueItemRepositoryMock.persist.mockRejectedValueOnce(new Error('write failed'));
            const state = buildState();
            await loadDefault(state);

            await state.requestSummaryNow();

            expect(mockLogger.error).toHaveBeenCalledWith('[EncounterSheetState] summary demand failed', {
                uuid: ENCOUNTER_UUID,
                message: 'write failed',
            });
            expect(failureNoticeMock.notify).toHaveBeenCalledTimes(1);
        });

        it('requeues a stuck summary item with the Now pace instead of duplicating it', async () => {
            const stuck = QueueItem.createForStep(
                ENCOUNTER_UUID,
                '/audio/session.dat',
                StepKey.EncounterSummary,
                CursorUnit.BlockIndex,
                ExecutionMode.Background,
            );
            stuck.setStatus(QueueItemStatus.Failed);
            queueItemRepositoryMock.findByEncounterAndStep.mockResolvedValue(stuck);
            const state = buildState();
            await loadDefault(state);

            await state.requestSummaryNow();

            expect(stuck.getExecutionMode()).toBe(ExecutionMode.Now);
            expect(stuck.getStatus()).toBe(QueueItemStatus.Pending);
            expect(queueItemRepositoryMock.persist).toHaveBeenCalledWith(stuck);
        });

        it('leaves a completed summary alone', async () => {
            const done = QueueItem.createForStep(
                ENCOUNTER_UUID,
                '/audio/session.dat',
                StepKey.EncounterSummary,
                CursorUnit.BlockIndex,
                ExecutionMode.Background,
            );
            done.setStatus(QueueItemStatus.Completed);
            queueItemRepositoryMock.findByEncounterAndStep.mockResolvedValue(done);
            const state = buildState();
            await loadDefault(state);

            await state.requestSummaryNow();

            expect(done.getExecutionMode()).toBe(ExecutionMode.Background);
            expect(queueItemRepositoryMock.persist).not.toHaveBeenCalled();
        });
    });
});
