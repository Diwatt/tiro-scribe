jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import { observable } from '@legendapp/state';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import type { AppLogger } from '@/Core/AppLogger';
import type { AppRouter } from '@/Core/AppRouter';
import { RoutePath } from '@/Navigation';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { StepKey } from '@/Entity/Value/StepKey';
import { Transcription } from '@/Entity/Transcription';
import { Patient } from '@/Entity/Patient';
import { Localization } from '@/Localization';
import {
    ActivityPhase,
    ActivityWait,
    DeviceState,
    EncounterDurationEstimate,
    EncounterProgress,
    EncounterProgressInput,
    EncounterReadiness,
    EncounterSummaryPlanner,
    SpeakerLineAssembler,
    PipelineActivity,
    type PipelineLifecycle,
    VoiceLabel,
    WaitReason,
} from '@/Pipeline';
import type { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { PatientRepository } from '@/Repository/PatientRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { PatientStatus } from '@/ViewModel/Patient/Value/PatientStatus';
import { PatientPreviewView } from '@/ViewModel/Patient/Value/PatientPreviewView';
import { AnalysisStageBuilder } from '@/ViewModel/Queue/AnalysisStageBuilder';
import { AnalysisStageStatus } from '@/ViewModel/Queue/Value/AnalysisStageStatus';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';

import { AnalysisPresenter } from '@/ViewModel/Encounter/Analysis/AnalysisPresenter';
import type { EncryptedAudioPresence, StepDurationEstimator } from '@/Pipeline';
import { PatientConfirmationReader } from '@/Service/PatientConfirmationReader';
import { PatientIdentityReader } from '@/Service/PatientIdentityReader';
import { AnalysisView } from '@/ViewModel/Encounter/Analysis/Value/AnalysisView';
import { AnalysisLoader } from '@/ViewModel/Encounter/Analysis/AnalysisLoader';
import { PipelineWatchCollection } from '@/ViewModel/Encounter/Analysis/Value/PipelineWatchCollection';
import { RepositoryCollection } from '@/ViewModel/Encounter/Analysis/Value/RepositoryCollection';
import { AnalysisState } from '@/ViewModel/Encounter/Analysis/AnalysisState';
import { ScreenLoadVerdict } from '@/ViewModel/ScreenLoad/ScreenLoadVerdict';
import { QueuedEncounterProgress } from '@/ViewModel/Queue/Value/QueuedEncounterProgress';
import { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import type { PatientListState } from '@/ViewModel/Patient/List/PatientListState';
import type { QueueState } from '@/ViewModel/Queue/QueueState';

dayjs.extend(utc);

const ENCOUNTER_UUID = 'enc-1';
const DURATION_MS = 3_120_000;
const localization = new Localization();
const ll = localization.getLL();
const encounterFormatter = new EncounterHeadingFormatter(localization);
const patientFormatter = new PatientFormatter(localization, encounterFormatter);
const stageBuilder = new AnalysisStageBuilder(localization);

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const tick = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 0));
};

const makeEncounter = (options: { patientId?: string | null; suggestedPatientId?: string | null } = {}): Encounter =>
    new Encounter({ therapistId: 'therapist-1',
        uuid: ENCOUNTER_UUID,
        createdAt: dayjs.utc('2026-11-04T10:30:00Z'),
        totalDuration: DURATION_MS,
        patientId: options.patientId === undefined ? 'patient-a' : options.patientId,
        suggestedPatientId: options.suggestedPatientId ?? null,
        encryptedAudioPaths: ['/audio/a.dat'],
    });

const makeTranscription = (labels: readonly string[] = [VoiceLabel.THERAPIST, VoiceLabel.PATIENT]): Transcription =>
    new Transcription({
        encounterId: ENCOUNTER_UUID,
        speechTurns: labels.map(
            (label, index) => new SpeechTurn(`turn-${index}`, index * 1_000, index * 1_000 + 500, 'text', 0.9, new SpeakerAttribution(label)),
        ),
    });

const makeItem = (
    step: StepKey,
    status: QueueItemStatus = QueueItemStatus.Pending,
    processingOffset = 0,
): QueueItem => new QueueItem({ encounterId: ENCOUNTER_UUID, step, cursorUnit: CursorUnit.Ms, processingOffset, status });

const makeProgress = (items: QueueItem[]): EncounterProgress =>
    EncounterProgress.fromQueueItems(items, new EncounterProgressInput(DURATION_MS, 4));

const makeQueued = (items: QueueItem[], runningStep: StepKey | null): QueuedEncounterProgress =>
    new QueuedEncounterProgress(
        makeEncounter(),
        makeProgress(items),
        runningStep,
        EncounterReadiness.fromQueueItems(items),
    );

const allCompletedItems = (): QueueItem[] => [
    makeItem(StepKey.Vad, QueueItemStatus.Completed),
    makeItem(StepKey.AsrSegmentPlanning, QueueItemStatus.Completed),
    makeItem(StepKey.Asr, QueueItemStatus.Completed),
    makeItem(StepKey.SpeakerAttribution, QueueItemStatus.Completed),
    makeItem(StepKey.Prosody, QueueItemStatus.Completed),
];

const makeState = (options: {
    encounter?: Encounter | null;
    transcription?: Transcription | null;
    queueItems?: QueueItem[];
    patientRank?: number | null;
    isAudioConsumed?: boolean;
    hasAudioOnDisk?: boolean;
    isConfirmed?: boolean;
    suggestedPatientId?: string | null;
    suggestedPatientRank?: number | null;
    patientEncounters?: Encounter[];
    patients?: PatientPreviewView[];
} = {}) => {
    const queueContent = observable(new QueueContent(null, []));
    const activity = new PipelineActivity();
    let processingListener: ((nbJobs: number) => void) | null = null;
    let encounter =
        options.encounter === undefined
            ? makeEncounter({ suggestedPatientId: options.suggestedPatientId ?? null })
            : options.encounter;
    let encounterPatientConfirmed = options.isConfirmed ?? true;
    let suggestedPatientId = options.suggestedPatientId ?? null;
    const transcription =
        options.transcription === undefined ? makeTranscription() : options.transcription;
    const queueItems = options.queueItems ?? [];
    const encounterRepository = {
        confirmProvisionalPatient: jest.fn(async (): Promise<void> => {
            encounterPatientConfirmed = true;
            encounter = new Encounter({ therapistId: 'therapist-1',
                uuid: encounter?.getUuid() ?? ENCOUNTER_UUID,
                patientId: encounter?.getPatientId() ?? null,
                suggestedPatientId: null,
                createdAt: dayjs.utc('2026-11-04T10:30:00Z'),
                totalDuration: DURATION_MS,
            });
        }),
        findByPatient: jest.fn(async (): Promise<Encounter[]> => options.patientEncounters ?? (encounter === null ? [] : [encounter])),
        findOne: jest.fn(async (): Promise<Encounter | null> => encounter),
        findTranscription: jest.fn(async (): Promise<Transcription | null> => transcription),
        reassignPatientAndPruneProvisional: jest.fn(async (_encounterId: string, targetPatientId: string): Promise<void> => {
            encounterPatientConfirmed = true;
            encounter = new Encounter({ therapistId: 'therapist-1',
                uuid: encounter?.getUuid() ?? ENCOUNTER_UUID,
                patientId: targetPatientId,
                suggestedPatientId: null,
                createdAt: dayjs.utc('2026-11-04T10:30:00Z'),
                totalDuration: DURATION_MS,
            });
        }),
    };
    const queueItemRepository = {
        findByEncounter: jest.fn(async (): Promise<QueueItem[]> => queueItems),
    };
    const asrSegmentRepository = { countForEncounter: jest.fn(async (): Promise<number> => 4) };
    const patientRank = options.patientRank === undefined ? 3 : options.patientRank;
    const suggestedPatientRank = options.suggestedPatientRank === undefined ? 2 : options.suggestedPatientRank;
    const patientRepository = {
        findOne: jest.fn(async (where: { uuid: string }): Promise<Patient | null> => {
            if (suggestedPatientId !== null && where.uuid === suggestedPatientId) {
                return new Patient({ uuid: where.uuid, isConfirmed: true });
            }
            if (where.uuid === 'patient-a' || encounter?.getPatientId() === where.uuid) {
                return new Patient({ uuid: where.uuid, isConfirmed: encounterPatientConfirmed });
            }

            return null;
        }),
        getCreationRank: jest.fn(async (patientUuid: string): Promise<number | null> => {
            if (suggestedPatientId !== null && patientUuid === suggestedPatientId) {
                return suggestedPatientRank;
            }

            return patientRank;
        }),
    };
    const patientListState = {
        load: jest.fn(async (): Promise<void> => {}),
        patients$: observable(options.patients ?? []),
    };
    const encryptedAudioPresence = {
        hasAudioOnDisk: jest.fn((): boolean => options.hasAudioOnDisk ?? false),
        isAudioDestroyed: jest.fn(
            (): boolean => (options.isAudioConsumed ?? true) && !(options.hasAudioOnDisk ?? false),
        ),
    };
    const pipelineLifecycle = {
        onProcessingFinished: jest.fn((listener: (nbJobs: number) => void): (() => void) => {
            processingListener = listener;

            return jest.fn();
        }),
    };
    const logger = makeLogger();
    const identityReader = new PatientIdentityReader(patientRepository as unknown as PatientRepository);
    const confirmationReader = new PatientConfirmationReader(
        encounterRepository as unknown as EncounterRepository,
        patientRepository as unknown as PatientRepository,
        identityReader,
    );
    const loader = new AnalysisLoader(
        new RepositoryCollection(
            encounterRepository as unknown as EncounterRepository,
            queueItemRepository as unknown as QueueItemRepository,
            asrSegmentRepository as unknown as AsrSegmentRepository,
            patientRepository as unknown as PatientRepository,
        ),
        encryptedAudioPresence as unknown as EncryptedAudioPresence,
        confirmationReader,
        identityReader,
        new EncounterSummaryPlanner(new SpeakerLineAssembler()),
        { estimate: jest.fn(async () => new EncounterDurationEstimate(new Map())) } as unknown as StepDurationEstimator,
    );
    const presenter = new AnalysisPresenter(
        localization,
        encounterFormatter,
        patientFormatter,
        stageBuilder,
    );
    const appRouter = { back: jest.fn(), open: jest.fn() };
    const state = new AnalysisState(
        logger,
        appRouter as unknown as AppRouter,
        encounterRepository as unknown as EncounterRepository,
        loader,
        presenter,
        new PipelineWatchCollection(
            { queue$: queueContent } as unknown as QueueState,
            activity,
            pipelineLifecycle as unknown as PipelineLifecycle,
        ),
        patientListState as unknown as PatientListState,
    );

    return {
        state,
        appRouter,
        queueContent,
        activity,
        encounterRepository,
        queueItemRepository,
        patientRepository,
        patientListState,
        encryptedAudioPresence,
        logger,
        triggerProcessingFinished: (): void => processingListener?.(1),
    };
};

const viewOf = (state: AnalysisState): AnalysisView => {
    const load = state.view$.get();
    if (load.verdict !== ScreenLoadVerdict.Ready) {
        throw new Error('The analysis follow-up is not ready');
    }

    return load.view;
};

describe('AnalysisState.load', () => {
    it('reads the encounter, its queue and builds the six stages', async () => {
        const items = allCompletedItems();
        const { state, encounterRepository, queueItemRepository, encryptedAudioPresence } = makeState({
            queueItems: items,
        });

        await state.load(ENCOUNTER_UUID);

        const reading = viewOf(state);
        expect(encounterRepository.findOne).toHaveBeenCalledWith({ uuid: ENCOUNTER_UUID });
        expect(queueItemRepository.findByEncounter).toHaveBeenCalledWith(ENCOUNTER_UUID);
        expect(encryptedAudioPresence.isAudioDestroyed).toHaveBeenCalledTimes(1);
        const encounter = makeEncounter();
        expect(reading.encounterLabel).toBe(
            `${encounterFormatter.getTitle(encounter.getCreatedAt())} · ${encounterFormatter.getDuration(DURATION_MS)}`,
        );
        expect(reading.stages.map((stage) => stage.title)).toEqual([
            ll.queue.voice(),
            ll.queue.text(),
            ll.queue.speakers(),
            ll.queue.voiceMeasurement(),
            ll.analysis.destroyed(),
            ll.analysis.recognition(),
            ll.analysis.summary(),
        ]);
        expect(reading.stages.map((stage) => stage.state)).toEqual([
            AnalysisStageStatus.Done,
            AnalysisStageStatus.Done,
            AnalysisStageStatus.Done,
            AnalysisStageStatus.Done,
            AnalysisStageStatus.Done,
            AnalysisStageStatus.Done,
            AnalysisStageStatus.Todo,
        ]);
        expect(reading.stages[2].detail).toBe(ll.analysis.speakersDetail());
        expect(reading.stages[4].detail).toBe(ll.analysis.destroyedDetail());
        expect(reading.stages[5].detail).toBe(patientFormatter.getPseudonym(3));
        expect(reading.stages[6].detail).toBe(ll.analysis.summaryDetail());
        expect(reading.status).toBeNull();
    });

    it('exposes whether the encounter may already be read', async () => {
        const readable = makeState({ queueItems: allCompletedItems() });
        const pending = makeState({ queueItems: [makeItem(StepKey.Asr, QueueItemStatus.Running)] });

        await readable.state.load(ENCOUNTER_UUID);
        await pending.state.load(ENCOUNTER_UUID);

        expect(viewOf(readable.state).isReadable).toBe(true);
        expect(viewOf(pending.state).isReadable).toBe(false);
    });

    it('reports the missing encounter and logs it', async () => {
        const { state, logger } = makeState({ encounter: null });

        await state.load(ENCOUNTER_UUID);

        const load = state.view$.get();
        expect(load.verdict).toBe(ScreenLoadVerdict.Failed);
        if (load.verdict === ScreenLoadVerdict.Failed) {
            expect(load.message).toBe(ll.analysis.loadFailed());
        }
        expect(logger.error).toHaveBeenCalledWith('[AnalysisState] load failed', {
            encounterUuid: ENCOUNTER_UUID,
            message: `Encounter not found: ${ENCOUNTER_UUID}`,
        });
    });

    it('reports a non-error repository failure as its string form', async () => {
        const { state, encounterRepository, logger } = makeState();
        encounterRepository.findOne.mockResolvedValue(null);
        encounterRepository.findOne.mockRejectedValueOnce('raw failure');

        await state.load(ENCOUNTER_UUID);

        expect(state.view$.get().verdict).toBe(ScreenLoadVerdict.Failed);
        expect(logger.error).toHaveBeenCalledWith('[AnalysisState] load failed', {
            encounterUuid: ENCOUNTER_UUID,
            message: 'raw failure',
        });
    });
});

describe('AnalysisState stages', () => {
    it('hides the speakers detail when a single voice was found', async () => {
        const { state } = makeState({
            transcription: makeTranscription([VoiceLabel.PATIENT]),
            queueItems: allCompletedItems(),
        });

        await state.load(ENCOUNTER_UUID);

        expect(viewOf(state).stages[2].detail).toBe('');
    });

    it('keeps audio destroyed todo while an audio step still holds it', async () => {
        const { state } = makeState({ queueItems: allCompletedItems(), isAudioConsumed: false });

        await state.load(ENCOUNTER_UUID);

        expect(viewOf(state).stages[4].state).toBe(AnalysisStageStatus.Todo);
        expect(viewOf(state).stages[4].detail).toBe(ll.analysis.destroyedWaiting());
    });

    it('keeps audio destroyed todo while the file is still on disk', async () => {
        const { state } = makeState({
            queueItems: allCompletedItems(),
            isAudioConsumed: true,
            hasAudioOnDisk: true,
        });

        await state.load(ENCOUNTER_UUID);

        expect(viewOf(state).stages[4].state).toBe(AnalysisStageStatus.Todo);
        expect(viewOf(state).stages[4].detail).toBe(ll.analysis.destroyedWaiting());
    });

    it('hides the speakers detail when no transcription was stored', async () => {
        const { state } = makeState({ transcription: null, queueItems: allCompletedItems() });

        await state.load(ENCOUNTER_UUID);

        expect(viewOf(state).stages[2].detail).toBe('');
    });

    it('keeps the subject todo without an attached patient', async () => {
        const { state, patientRepository } = makeState({
            encounter: makeEncounter({ patientId: null }),
            queueItems: allCompletedItems(),
        });

        await state.load(ENCOUNTER_UUID);

        expect(viewOf(state).stages[5].state).toBe(AnalysisStageStatus.Todo);
        expect(viewOf(state).stages[5].detail).toBe('');
        expect(patientRepository.getCreationRank).not.toHaveBeenCalled();
    });

    it('keeps the subject todo when the attached patient has no rank', async () => {
        const { state } = makeState({ patientRank: null, queueItems: allCompletedItems() });

        await state.load(ENCOUNTER_UUID);

        expect(viewOf(state).stages[5].state).toBe(AnalysisStageStatus.Todo);
        expect(viewOf(state).stages[5].detail).toBe('');
    });

    it('shows a pending summary without detail once it is requested', async () => {
        const items = [...allCompletedItems(), makeItem(StepKey.EncounterSummary)];
        const { state } = makeState({ queueItems: items });

        await state.load(ENCOUNTER_UUID);

        expect(viewOf(state).stages[6].state).toBe(AnalysisStageStatus.Todo);
        expect(viewOf(state).stages[6].detail).toBe('');
    });

    it('marks the summary running while the worker runs it', async () => {
        const items = [...allCompletedItems(), makeItem(StepKey.EncounterSummary)];
        const { state, queueContent } = makeState({ queueItems: items });
        queueContent.set(new QueueContent(makeQueued(items, StepKey.EncounterSummary), []));

        await state.load(ENCOUNTER_UUID);

        expect(viewOf(state).stages[6].state).toBe(AnalysisStageStatus.Running);
    });

    it('marks the summary done once its item completed', async () => {
        const items = [...allCompletedItems(), makeItem(StepKey.EncounterSummary, QueueItemStatus.Completed)];
        const { state } = makeState({ queueItems: items });

        await state.load(ENCOUNTER_UUID);

        expect(viewOf(state).stages[6].state).toBe(AnalysisStageStatus.Done);
    });
});

describe('AnalysisState live updates', () => {
    it('follows the live queue reading progress', async () => {
        const { state, queueContent } = makeState({
            queueItems: [makeItem(StepKey.Vad), makeItem(StepKey.Asr)],
        });
        await state.load(ENCOUNTER_UUID);
        expect(viewOf(state).stages[1].state).toBe(AnalysisStageStatus.Todo);

        const items = allCompletedItems();
        queueContent.set(new QueueContent(makeQueued(items, StepKey.Asr), []));

        expect(viewOf(state).stages[1].state).toBe(AnalysisStageStatus.Running);
        expect(viewOf(state).status?.title).toBe(ll.queue.activeOnBattery());
    });

    it('rereads the encounter when a processing pass finished', async () => {
        const { state, encounterRepository, queueItemRepository, triggerProcessingFinished } = makeState({
            encounter: makeEncounter({ patientId: null }),
            queueItems: [makeItem(StepKey.Asr)],
        });
        await state.load(ENCOUNTER_UUID);
        expect(viewOf(state).stages[5].state).toBe(AnalysisStageStatus.Todo);

        encounterRepository.findOne.mockResolvedValue(makeEncounter({ patientId: 'patient-a' }));
        queueItemRepository.findByEncounter.mockResolvedValue(allCompletedItems());
        triggerProcessingFinished();
        await tick();

        expect(viewOf(state).stages[5].state).toBe(AnalysisStageStatus.Done);
        expect(viewOf(state).stages[5].detail).toBe(patientFormatter.getPseudonym(3));
    });

    it('stops following the queue once disposed', async () => {
        const { state, queueContent } = makeState({ queueItems: [makeItem(StepKey.Asr)] });
        await state.load(ENCOUNTER_UUID);
        const before = viewOf(state);

        state.dispose();
        queueContent.set(new QueueContent(makeQueued(allCompletedItems(), StepKey.Asr), []));

        expect(viewOf(state)).toBe(before);
    });
});

describe('AnalysisState status', () => {
    it('shows the queued wording while the encounter waits behind another one', async () => {
        const { state, queueContent } = makeState({ queueItems: allCompletedItems() });
        queueContent.set(new QueueContent(null, [makeQueued(allCompletedItems(), null)]));

        await state.load(ENCOUNTER_UUID);

        const status = viewOf(state).status;
        expect(status?.title).toBe(ll.queue.queued());
        expect(status?.detail).toBe(ll.queue.queuedDetail());
        expect(status?.isActive()).toBe(false);
    });

    it('shows the active wording on charge', async () => {
        const { state, queueContent, activity } = makeState({ queueItems: allCompletedItems() });
        activity.setLastDeviceState(DeviceState.unknown().withCharging(true));
        queueContent.set(new QueueContent(makeQueued(allCompletedItems(), null), []));

        await state.load(ENCOUNTER_UUID);

        expect(viewOf(state).status?.title).toBe(ll.queue.charging());
        expect(viewOf(state).status?.isActive()).toBe(true);
    });

    it('tells the running stage and its percent', async () => {
        const { state, queueContent } = makeState({ queueItems: allCompletedItems() });
        queueContent.set(new QueueContent(makeQueued(allCompletedItems(), StepKey.Asr), []));

        await state.load(ENCOUNTER_UUID);

        expect(viewOf(state).status?.detail).toBe(ll.queue.runningDetail({ stage: ll.queue.text(), percent: 100 }));
    });

    it.each([null, StepKey.EncounterSummary])('has no percent outside the measured stages (%s)', async (runningStep) => {
        const { state, queueContent } = makeState({ queueItems: allCompletedItems() });
        queueContent.set(new QueueContent(makeQueued(allCompletedItems(), runningStep), []));

        await state.load(ENCOUNTER_UUID);

        expect(viewOf(state).status?.detail).toBeNull();
    });

    it('explains the waiting for charge state', async () => {
        const { state, queueContent, activity } = makeState({ queueItems: allCompletedItems() });
        queueContent.set(new QueueContent(makeQueued(allCompletedItems(), null), []));
        activity.setPhase(ActivityPhase.Waiting);
        activity.setWait(new ActivityWait(WaitReason.ChargingRequired, null, 0, null));

        await state.load(ENCOUNTER_UUID);

        const status = viewOf(state).status;
        expect(status?.title).toBe(ll.queue.waitingForCharge());
        expect(status?.detail).toBe(ll.queue.waitingForChargeDetail());
    });

    it('explains the cooling pause state', async () => {
        const { state, queueContent, activity } = makeState({ queueItems: allCompletedItems() });
        queueContent.set(new QueueContent(makeQueued(allCompletedItems(), null), []));
        activity.setPhase(ActivityPhase.Waiting);
        activity.setWait(new ActivityWait(WaitReason.ThermalHeadroomLow, null, 0, null));

        await state.load(ENCOUNTER_UUID);

        const status = viewOf(state).status;
        expect(status?.title).toBe(ll.queue.coolingDown());
        expect(status?.detail).toBe(ll.queue.coolingDownDetail());
    });

    it('explains the failed pass retry state', async () => {
        const { state, queueContent } = makeState({ queueItems: allCompletedItems() });
        queueContent.set(new QueueContent(makeQueued(allCompletedItems(), null), [], WaitReason.ProcessingFailed));

        await state.load(ENCOUNTER_UUID);

        const status = viewOf(state).status;
        expect(status?.title).toBe(ll.queue.retrying());
        expect(status?.detail).toBe(ll.queue.retryingDetail());
    });

    it('treats the cooldown pause between jobs as active', async () => {
        const { state, queueContent, activity } = makeState({ queueItems: allCompletedItems() });
        queueContent.set(new QueueContent(makeQueued(allCompletedItems(), null), []));
        activity.setPhase(ActivityPhase.Waiting);
        activity.setWait(new ActivityWait(WaitReason.CooldownPause, null, 0, null));

        await state.load(ENCOUNTER_UUID);

        expect(viewOf(state).status?.title).toBe(ll.queue.activeOnBattery());
    });

    it('shows the queued wording while a non thermal wait holds the pass', async () => {
        const { state, queueContent, activity } = makeState({ queueItems: allCompletedItems() });
        activity.setLastDeviceState(DeviceState.unknown().withCharging(true));
        queueContent.set(new QueueContent(makeQueued(allCompletedItems(), null), []));
        activity.setPhase(ActivityPhase.Waiting);
        activity.setWait(new ActivityWait(WaitReason.MemoryInsufficient, null, 0, null));

        await state.load(ENCOUNTER_UUID);

        const status = viewOf(state).status;
        expect(status?.title).toBe(ll.queue.queued());
        expect(status?.detail).toBe(ll.queue.queuedDetail());
        expect(status?.isActive()).toBe(false);
    });

    it('starts on the loading state before the encounter is read', async () => {
        const { state, encounterRepository } = makeState();
        const seen: string[] = [];
        encounterRepository.findOne.mockImplementation(async () => {
            seen.push(state.view$.get().verdict);

            return makeEncounter();
        });

        await state.load(ENCOUNTER_UUID);

        expect(seen[0]).toBe(ScreenLoadVerdict.Loading);
    });

    it('updates the status when the activity changes after load', async () => {
        const { state, queueContent, activity } = makeState({ queueItems: allCompletedItems() });
        activity.setLastDeviceState(DeviceState.unknown().withCharging(true));
        queueContent.set(new QueueContent(makeQueued(allCompletedItems(), null), []));
        await state.load(ENCOUNTER_UUID);

        activity.setPhase(ActivityPhase.Waiting);
        activity.setWait(new ActivityWait(WaitReason.ProcessingFailed, null, 0, null));

        expect(viewOf(state).status?.title).toBe(ll.queue.retrying());
    });
});

describe('AnalysisState new-voice confirmation', () => {
    const makeConfirmationState = (options: Parameters<typeof makeState>[0] = {}) =>
        makeState({
            isConfirmed: false,
            suggestedPatientId: 'patient-closest',
            patientRank: 4,
            suggestedPatientRank: 2,
            queueItems: allCompletedItems(),
            ...options,
        });

    it('marks the subject stage asking and exposes the closest candidate', async () => {
        const { state } = makeConfirmationState();

        await state.load(ENCOUNTER_UUID);

        const reading = viewOf(state);
        expect(reading.stages[5].state).toBe(AnalysisStageStatus.Ask);
        expect(reading.stages[5].detail).toBe(ll.analysis.recognitionAsk());
        expect(reading.patientConfirmation?.closestPatientName).toBe(patientFormatter.getPseudonym(2));
        expect(reading.patientConfirmation?.hasClosestPatient()).toBe(true);
    });

    it('exposes no closest candidate when the encounter carries no suggestion', async () => {
        const { state } = makeConfirmationState({ suggestedPatientId: null });

        await state.load(ENCOUNTER_UUID);

        const confirmation = viewOf(state).patientConfirmation;
        expect(confirmation?.closestPatientName).toBeNull();
        expect(confirmation?.hasClosestPatient()).toBe(false);
        expect(viewOf(state).stages[5].state).toBe(AnalysisStageStatus.Ask);
    });

    it('shows the confirmation card on a provisional patient with several encounters', async () => {
        const other = new Encounter({ therapistId: 'therapist-1', uuid: 'enc-other', patientId: 'patient-a' });
        const { state } = makeConfirmationState({ patientEncounters: [makeEncounter(), other] });

        await state.load(ENCOUNTER_UUID);

        const reading = viewOf(state);
        expect(reading.patientConfirmation?.closestPatientName).toBe(patientFormatter.getPseudonym(2));
        expect(reading.stages[5].state).toBe(AnalysisStageStatus.Ask);
    });

    it('keeps the confirmation card off a confirmed patient', async () => {
        const { state } = makeConfirmationState({ isConfirmed: true });

        await state.load(ENCOUNTER_UUID);

        expect(viewOf(state).patientConfirmation).toBeNull();
        expect(viewOf(state).stages[5].state).toBe(AnalysisStageStatus.Done);
    });

    it('confirms the new subject and refreshes the stage to done', async () => {
        const { state, encounterRepository } = makeConfirmationState();
        await state.load(ENCOUNTER_UUID);

        await state.confirmAsNewPatient();

        expect(encounterRepository.confirmProvisionalPatient).toHaveBeenCalledWith(ENCOUNTER_UUID);
        const reading = viewOf(state);
        expect(reading.patientConfirmation).toBeNull();
        expect(reading.stages[5].state).toBe(AnalysisStageStatus.Done);
        expect(reading.stages[5].detail).toBe(patientFormatter.getPseudonym(4));
    });

    it('assigns the encounter to the suggested patient and refreshes to the target pseudonym', async () => {
        const { state, encounterRepository } = makeConfirmationState();
        await state.load(ENCOUNTER_UUID);

        await state.assignToSuggestedPatient();

        expect(encounterRepository.reassignPatientAndPruneProvisional).toHaveBeenCalledWith(
            ENCOUNTER_UUID,
            'patient-closest',
        );
        const reading = viewOf(state);
        expect(reading.patientConfirmation).toBeNull();
        expect(reading.stages[5].state).toBe(AnalysisStageStatus.Done);
        expect(reading.stages[5].detail).toBe(patientFormatter.getPseudonym(2));
    });

    it('assigns the encounter to a chosen patient and closes the selector', async () => {
        const { state, encounterRepository, patientListState } = makeConfirmationState();
        await state.load(ENCOUNTER_UUID);
        await state.openSelector();
        state.setQuery('sujet');
        expect(state.isSelectorOpen$.get()).toBe(true);
        expect(patientListState.load).toHaveBeenCalled();

        await state.assignToPatient('patient-closest');

        expect(encounterRepository.reassignPatientAndPruneProvisional).toHaveBeenCalledWith(
            ENCOUNTER_UUID,
            'patient-closest',
        );
        expect(state.isSelectorOpen$.get()).toBe(false);
        expect(state.query$.get()).toBe('');
    });

    it('does nothing without an encounter uuid', async () => {
        const { state, encounterRepository } = makeConfirmationState();

        await state.confirmAsNewPatient();
        await state.assignToPatient('patient-closest');
        await state.assignToSuggestedPatient();

        expect(encounterRepository.confirmProvisionalPatient).not.toHaveBeenCalled();
        expect(encounterRepository.reassignPatientAndPruneProvisional).not.toHaveBeenCalled();
    });

    it('logs a confirmation failure without crashing', async () => {
        const { state, encounterRepository, logger } = makeConfirmationState();
        await state.load(ENCOUNTER_UUID);
        encounterRepository.confirmProvisionalPatient.mockRejectedValueOnce(new Error('locked'));

        await state.confirmAsNewPatient();

        expect(logger.error).toHaveBeenCalledWith('[AnalysisState] confirmation failed', {
            encounterUuid: ENCOUNTER_UUID,
            message: 'locked',
        });
    });

    it('logs a reassignment failure without crashing', async () => {
        const { state, encounterRepository, logger } = makeConfirmationState();
        await state.load(ENCOUNTER_UUID);
        encounterRepository.reassignPatientAndPruneProvisional.mockRejectedValueOnce(new Error('locked'));

        await state.assignToPatient('patient-closest');

        expect(logger.error).toHaveBeenCalledWith('[AnalysisState] reassignment failed', {
            encounterUuid: ENCOUNTER_UUID,
            message: 'locked',
        });
    });

    it('does not open the selector without a pending confirmation', async () => {
        const { state, patientListState } = makeState({ queueItems: allCompletedItems() });
        await state.load(ENCOUNTER_UUID);

        await state.openSelector();

        expect(state.isSelectorOpen$.get()).toBe(false);
        expect(patientListState.load).not.toHaveBeenCalled();
    });
});

describe('AnalysisState navigation', () => {
    it('goes back on demand', () => {
        const { state, appRouter } = makeState();

        state.goBack();

        expect(appRouter.back).toHaveBeenCalledTimes(1);
    });

    it('opens the transcript of the loaded encounter', async () => {
        const { state, appRouter } = makeState({ queueItems: allCompletedItems() });
        await state.load(ENCOUNTER_UUID);

        state.openTranscript();

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.ENCOUNTER, { encounterUuid: ENCOUNTER_UUID });
    });

    it('opens the voice identification of the loaded encounter', async () => {
        const { state, appRouter } = makeState();
        await state.load(ENCOUNTER_UUID);

        state.openIdentification();

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.IDENTIFICATION, {
            encounterUuid: ENCOUNTER_UUID,
        });
    });

    it('opens nothing before any load', () => {
        const { state, appRouter } = makeState();

        state.openTranscript();
        state.openIdentification();

        expect(appRouter.open).not.toHaveBeenCalled();
    });
});

describe('AnalysisState assignable patients', () => {
    const patients = [
        new PatientPreviewView('patient-new-voice', 'Sujet 2', '2', '', '1 séance', PatientStatus.NewVoice, 'Nouvelle voix à confirmer'),
        new PatientPreviewView('patient-closest', 'Sujet 4', '4', '', '', PatientStatus.None, ''),
        new PatientPreviewView('patient-analysing', 'Sujet 5', '5', '', '', PatientStatus.Analysing, 'Analyse en cours'),
    ];

    it('excludes the provisional patient and every other unconfirmed voice, and filters on the query', async () => {
        const { state } = makeState({
            isConfirmed: false,
            suggestedPatientId: 'patient-closest',
            patients,
            queueItems: allCompletedItems(),
        });
        await state.load(ENCOUNTER_UUID);

        expect(state.getAssignablePatients().map((patient) => patient.id)).toEqual([
            'patient-closest',
            'patient-analysing',
        ]);
        state.setQuery('sujet 5');
        expect(state.getAssignablePatients().map((patient) => patient.id)).toEqual(['patient-analysing']);
        state.closeSelector();
        expect(state.query$.get()).toBe('');
    });
});
