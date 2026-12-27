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
import { CursorUnit } from '@/Entity/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { StepKey } from '@/Entity/StepKey';
import { Transcription } from '@/Entity/Transcription';
import { Localization } from '@/Localization';
import {
    ActivityPhase,
    ActivityWait,
    EncounterProgress,
    PipelineActivity,
    type PipelineLifecycle,
    StepGraph,
    VoiceLabel,
    WaitReason,
} from '@/Pipeline';
import type { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { PatientRepository } from '@/Repository/PatientRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { AnalysisStageBuilder, EncounterScreenDisplay, PatientDisplay, StageState } from '@/Screen/Display';
import { TurnTimingResolver } from '@/Screen/Display/Encounter/TurnTimingResolver';
import type { EncryptedAudioPresence } from '@/Service/EncryptedAudioPresence';
import { EncounterAnalysisSnapshot } from '@/State/EncounterAnalysisSnapshot';
import { EncounterAnalysisState } from '@/State/EncounterAnalysisState';
import { QueuedEncounterProgress } from '@/State/QueuedEncounterProgress';
import { QueueSnapshot } from '@/State/QueueSnapshot';
import type { QueueState } from '@/State/QueueState';

dayjs.extend(utc);

const ENCOUNTER_UUID = 'enc-1';
const DURATION_MS = 3_120_000;
const localization = new Localization();
const ll = localization.getLL();
const encounterDisplay = new EncounterScreenDisplay(localization, new TurnTimingResolver());
const patientDisplay = new PatientDisplay(localization, encounterDisplay);
const stageBuilder = new AnalysisStageBuilder(localization);

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const tick = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 0));
};

const makeEncounter = (options: { patientId?: string | null } = {}): Encounter =>
    new Encounter({
        uuid: ENCOUNTER_UUID,
        createdAt: dayjs.utc('2026-11-04T10:30:00Z'),
        totalDuration: DURATION_MS,
        patientId: options.patientId === undefined ? 'patient-a' : options.patientId,
        encryptedAudioPaths: ['/audio/a.dat'],
    });

const makeTranscription = (labels: readonly string[] = [VoiceLabel.THERAPIST, VoiceLabel.PATIENT]): Transcription =>
    new Transcription({
        encounterId: ENCOUNTER_UUID,
        speechTurns: labels.map(
            (label, index) => new SpeechTurn(`turn-${index}`, index * 1_000, index * 1_000 + 500, 'text', label, 0.9),
        ),
    });

const makeItem = (
    step: StepKey,
    status: QueueItemStatus = QueueItemStatus.Pending,
    processingOffset = 0,
): QueueItem => new QueueItem({ encounterId: ENCOUNTER_UUID, step, cursorUnit: CursorUnit.Ms, processingOffset, status });

const makeProgress = (items: QueueItem[]): EncounterProgress =>
    EncounterProgress.fromQueueItems(items, DURATION_MS, 4);

const makeQueued = (items: QueueItem[], runningStep: StepKey | null): QueuedEncounterProgress =>
    new QueuedEncounterProgress(makeEncounter(), makeProgress(items), runningStep);

const allCompletedItems = (): QueueItem[] => [
    makeItem(StepKey.Vad, QueueItemStatus.Completed),
    makeItem(StepKey.Segmenting, QueueItemStatus.Completed),
    makeItem(StepKey.Asr, QueueItemStatus.Completed),
    makeItem(StepKey.SpeakerAttribution, QueueItemStatus.Completed),
];

const makeState = (options: {
    encounter?: Encounter | null;
    transcription?: Transcription | null;
    queueItems?: QueueItem[];
    patientRank?: number | null;
    isAudioConsumed?: boolean;
    hasAudioOnDisk?: boolean;
} = {}) => {
    const queueSnapshot = observable(new QueueSnapshot(null, [], false, false));
    const activity = new PipelineActivity();
    let processingListener: ((nbJobs: number) => void) | null = null;
    const encounter = options.encounter === undefined ? makeEncounter() : options.encounter;
    const transcription =
        options.transcription === undefined ? makeTranscription() : options.transcription;
    const queueItems = options.queueItems ?? [];
    const encounterRepository = {
        findOne: jest.fn(async (): Promise<Encounter | null> => encounter),
        findTranscription: jest.fn(async (): Promise<Transcription | null> => transcription),
    };
    const queueItemRepository = {
        findByEncounter: jest.fn(async (): Promise<QueueItem[]> => queueItems),
    };
    const asrSegmentRepository = { countForEncounter: jest.fn(async (): Promise<number> => 4) };
    const patientRank = options.patientRank === undefined ? 3 : options.patientRank;
    const patientRepository = { getCreationRankOf: jest.fn(async (): Promise<number | null> => patientRank) };
    const stepGraph = { isAudioConsumed: jest.fn((): boolean => options.isAudioConsumed ?? true) };
    const encryptedAudioPresence = { hasAudioOnDisk: jest.fn((): boolean => options.hasAudioOnDisk ?? false) };
    const pipelineLifecycle = {
        onProcessingFinished: jest.fn((listener: (nbJobs: number) => void): (() => void) => {
            processingListener = listener;

            return jest.fn();
        }),
    };
    const logger = makeLogger();
    const state = new EncounterAnalysisState(
        logger,
        encounterRepository as unknown as EncounterRepository,
        queueItemRepository as unknown as QueueItemRepository,
        asrSegmentRepository as unknown as AsrSegmentRepository,
        patientRepository as unknown as PatientRepository,
        encounterDisplay,
        patientDisplay,
        stageBuilder,
        stepGraph as unknown as StepGraph,
        encryptedAudioPresence as unknown as EncryptedAudioPresence,
        { snapshot$: queueSnapshot } as unknown as QueueState,
        activity,
        pipelineLifecycle as unknown as PipelineLifecycle,
        localization,
    );

    return {
        state,
        queueSnapshot,
        activity,
        encounterRepository,
        queueItemRepository,
        patientRepository,
        stepGraph,
        encryptedAudioPresence,
        logger,
        triggerProcessingFinished: (): void => processingListener?.(1),
    };
};

describe('EncounterAnalysisState.load', () => {
    it('reads the encounter, its queue and builds the six stages', async () => {
        const items = allCompletedItems();
        const { state, encounterRepository, queueItemRepository, stepGraph, encryptedAudioPresence } = makeState({
            queueItems: items,
        });

        await state.load(ENCOUNTER_UUID);

        const snapshot = state.snapshot$.get();
        expect(encounterRepository.findOne).toHaveBeenCalledWith({ uuid: ENCOUNTER_UUID });
        expect(queueItemRepository.findByEncounter).toHaveBeenCalledWith(ENCOUNTER_UUID);
        expect(stepGraph.isAudioConsumed).toHaveBeenCalledWith(items);
        expect(encryptedAudioPresence.hasAudioOnDisk).toHaveBeenCalledTimes(1);
        expect(snapshot.isLoading).toBe(false);
        expect(snapshot.error).toBeNull();
        const encounter = makeEncounter();
        expect(snapshot.encounterLabel).toBe(
            `${encounterDisplay.getTitleOf(encounter.getCreatedAt())} · ${encounterDisplay.getDurationOf(DURATION_MS)}`,
        );
        expect(snapshot.stages.map((stage) => stage.title)).toEqual([
            ll.queue.voice(),
            ll.queue.text(),
            ll.queue.speakers(),
            ll.analysis.destroyed(),
            ll.analysis.recognition(),
            ll.analysis.summary(),
        ]);
        expect(snapshot.stages.map((stage) => stage.state)).toEqual([
            StageState.Done,
            StageState.Done,
            StageState.Done,
            StageState.Done,
            StageState.Done,
            StageState.Todo,
        ]);
        expect(snapshot.stages[2].detail).toBe(ll.analysis.speakersDetail());
        expect(snapshot.stages[3].detail).toBe(ll.analysis.destroyedDetail());
        expect(snapshot.stages[4].detail).toBe(patientDisplay.getPseudonymOf(3));
        expect(snapshot.stages[5].detail).toBe(ll.analysis.summaryDetail());
        expect(snapshot.status).toBeNull();
    });

    it('reports the missing encounter and logs it', async () => {
        const { state, logger } = makeState({ encounter: null });

        await state.load(ENCOUNTER_UUID);

        expect(state.snapshot$.get().error).toBe(`Encounter not found: ${ENCOUNTER_UUID}`);
        expect(state.snapshot$.get().isLoading).toBe(false);
        expect(logger.error).toHaveBeenCalledWith('[EncounterAnalysisState] load failed', {
            encounterUuid: ENCOUNTER_UUID,
            message: `Encounter not found: ${ENCOUNTER_UUID}`,
        });
    });

    it('reports a non-error repository failure as its string form', async () => {
        const { state, encounterRepository, logger } = makeState();
        encounterRepository.findOne.mockResolvedValue(null);
        encounterRepository.findOne.mockRejectedValueOnce('raw failure');

        await state.load(ENCOUNTER_UUID);

        expect(state.snapshot$.get().error).toBe('raw failure');
        expect(logger.error).toHaveBeenCalledWith('[EncounterAnalysisState] load failed', {
            encounterUuid: ENCOUNTER_UUID,
            message: 'raw failure',
        });
    });
});

describe('EncounterAnalysisState stages', () => {
    it('hides the speakers detail when a single voice was found', async () => {
        const { state } = makeState({
            transcription: makeTranscription([VoiceLabel.PATIENT]),
            queueItems: allCompletedItems(),
        });

        await state.load(ENCOUNTER_UUID);

        expect(state.snapshot$.get().stages[2].detail).toBe('');
    });

    it('keeps audio destroyed todo while an audio step still holds it', async () => {
        const { state } = makeState({ queueItems: allCompletedItems(), isAudioConsumed: false });

        await state.load(ENCOUNTER_UUID);

        expect(state.snapshot$.get().stages[3].state).toBe(StageState.Todo);
        expect(state.snapshot$.get().stages[3].detail).toBe('');
    });

    it('keeps audio destroyed todo while the file is still on disk', async () => {
        const { state } = makeState({
            queueItems: allCompletedItems(),
            isAudioConsumed: true,
            hasAudioOnDisk: true,
        });

        await state.load(ENCOUNTER_UUID);

        expect(state.snapshot$.get().stages[3].state).toBe(StageState.Todo);
        expect(state.snapshot$.get().stages[3].detail).toBe('');
    });

    it('hides the speakers detail when no transcription was stored', async () => {
        const { state } = makeState({ transcription: null, queueItems: allCompletedItems() });

        await state.load(ENCOUNTER_UUID);

        expect(state.snapshot$.get().stages[2].detail).toBe('');
    });

    it('keeps the subject todo without an attached patient', async () => {
        const { state, patientRepository } = makeState({
            encounter: makeEncounter({ patientId: null }),
            queueItems: allCompletedItems(),
        });

        await state.load(ENCOUNTER_UUID);

        expect(state.snapshot$.get().stages[4].state).toBe(StageState.Todo);
        expect(state.snapshot$.get().stages[4].detail).toBe('');
        expect(patientRepository.getCreationRankOf).not.toHaveBeenCalled();
    });

    it('keeps the subject todo when the attached patient has no rank', async () => {
        const { state } = makeState({ patientRank: null, queueItems: allCompletedItems() });

        await state.load(ENCOUNTER_UUID);

        expect(state.snapshot$.get().stages[4].state).toBe(StageState.Todo);
        expect(state.snapshot$.get().stages[4].detail).toBe('');
    });

    it('shows a pending summary without detail once it is requested', async () => {
        const items = [...allCompletedItems(), makeItem(StepKey.EncounterSummary)];
        const { state } = makeState({ queueItems: items });

        await state.load(ENCOUNTER_UUID);

        expect(state.snapshot$.get().stages[5].state).toBe(StageState.Todo);
        expect(state.snapshot$.get().stages[5].detail).toBe('');
    });

    it('marks the summary running while the worker runs it', async () => {
        const items = [...allCompletedItems(), makeItem(StepKey.EncounterSummary)];
        const { state, queueSnapshot } = makeState({ queueItems: items });
        queueSnapshot.set(new QueueSnapshot(makeQueued(items, StepKey.EncounterSummary), [], false, false));

        await state.load(ENCOUNTER_UUID);

        expect(state.snapshot$.get().stages[5].state).toBe(StageState.Running);
    });

    it('marks the summary done once its item completed', async () => {
        const items = [...allCompletedItems(), makeItem(StepKey.EncounterSummary, QueueItemStatus.Completed)];
        const { state } = makeState({ queueItems: items });

        await state.load(ENCOUNTER_UUID);

        expect(state.snapshot$.get().stages[5].state).toBe(StageState.Done);
    });
});

describe('EncounterAnalysisState live updates', () => {
    it('follows the live queue snapshot progress', async () => {
        const { state, queueSnapshot } = makeState({
            queueItems: [makeItem(StepKey.Vad), makeItem(StepKey.Asr)],
        });
        await state.load(ENCOUNTER_UUID);
        expect(state.snapshot$.get().stages[1].state).toBe(StageState.Todo);

        const items = allCompletedItems();
        queueSnapshot.set(new QueueSnapshot(makeQueued(items, StepKey.Asr), [], false, false));

        expect(state.snapshot$.get().stages[1].state).toBe(StageState.Running);
        expect(state.snapshot$.get().status?.title).toBe(ll.queue.activeOnBattery());
    });

    it('rereads the encounter when a processing pass finished', async () => {
        const { state, encounterRepository, queueItemRepository, triggerProcessingFinished } = makeState({
            encounter: makeEncounter({ patientId: null }),
            queueItems: [makeItem(StepKey.Asr)],
        });
        await state.load(ENCOUNTER_UUID);
        expect(state.snapshot$.get().stages[4].state).toBe(StageState.Todo);

        encounterRepository.findOne.mockResolvedValue(makeEncounter({ patientId: 'patient-a' }));
        queueItemRepository.findByEncounter.mockResolvedValue(allCompletedItems());
        triggerProcessingFinished();
        await tick();

        expect(state.snapshot$.get().stages[4].state).toBe(StageState.Done);
        expect(state.snapshot$.get().stages[4].detail).toBe(patientDisplay.getPseudonymOf(3));
    });

    it('stops following the queue once disposed', async () => {
        const { state, queueSnapshot } = makeState({ queueItems: [makeItem(StepKey.Asr)] });
        await state.load(ENCOUNTER_UUID);
        const before = state.snapshot$.get();

        state.dispose();
        queueSnapshot.set(new QueueSnapshot(makeQueued(allCompletedItems(), StepKey.Asr), [], false, false));

        expect(state.snapshot$.get()).toBe(before);
    });
});

describe('EncounterAnalysisState status', () => {
    it('shows the queued wording while the encounter waits behind another one', async () => {
        const { state, queueSnapshot } = makeState({ queueItems: allCompletedItems() });
        queueSnapshot.set(new QueueSnapshot(null, [makeQueued(allCompletedItems(), null)], false, false));

        await state.load(ENCOUNTER_UUID);

        const status = state.snapshot$.get().status;
        expect(status?.title).toBe(ll.queue.queued());
        expect(status?.detail).toBe(ll.queue.queuedDetail());
        expect(status?.isActive()).toBe(false);
    });

    it('shows the active wording on charge', async () => {
        const { state, queueSnapshot } = makeState({ queueItems: allCompletedItems() });
        queueSnapshot.set(new QueueSnapshot(makeQueued(allCompletedItems(), null), [], true, false));

        await state.load(ENCOUNTER_UUID);

        expect(state.snapshot$.get().status?.title).toBe(ll.queue.charging());
        expect(state.snapshot$.get().status?.isActive()).toBe(true);
    });

    it('explains the waiting for charge state', async () => {
        const { state, queueSnapshot, activity } = makeState({ queueItems: allCompletedItems() });
        queueSnapshot.set(new QueueSnapshot(makeQueued(allCompletedItems(), null), [], false, false));
        activity.setPhase(ActivityPhase.Waiting);
        activity.setWait(new ActivityWait(WaitReason.ChargingRequired, null, 0, null));

        await state.load(ENCOUNTER_UUID);

        const status = state.snapshot$.get().status;
        expect(status?.title).toBe(ll.queue.waitingForCharge());
        expect(status?.detail).toBe(ll.queue.waitingForChargeDetail());
    });

    it('explains the cooling pause state', async () => {
        const { state, queueSnapshot, activity } = makeState({ queueItems: allCompletedItems() });
        queueSnapshot.set(new QueueSnapshot(makeQueued(allCompletedItems(), null), [], false, false));
        activity.setPhase(ActivityPhase.Waiting);
        activity.setWait(new ActivityWait(WaitReason.ThermalHeadroomLow, null, 0, null));

        await state.load(ENCOUNTER_UUID);

        const status = state.snapshot$.get().status;
        expect(status?.title).toBe(ll.queue.coolingDown());
        expect(status?.detail).toBe(ll.queue.coolingDownDetail());
    });

    it('explains the failed pass retry state', async () => {
        const { state, queueSnapshot } = makeState({ queueItems: allCompletedItems() });
        queueSnapshot.set(new QueueSnapshot(makeQueued(allCompletedItems(), null), [], false, true));

        await state.load(ENCOUNTER_UUID);

        const status = state.snapshot$.get().status;
        expect(status?.title).toBe(ll.queue.retrying());
        expect(status?.detail).toBe(ll.queue.retryingDetail());
    });

    it('treats the cooldown pause between jobs as active', async () => {
        const { state, queueSnapshot, activity } = makeState({ queueItems: allCompletedItems() });
        queueSnapshot.set(new QueueSnapshot(makeQueued(allCompletedItems(), null), [], false, false));
        activity.setPhase(ActivityPhase.Waiting);
        activity.setWait(new ActivityWait(WaitReason.CooldownPause, null, 0, null));

        await state.load(ENCOUNTER_UUID);

        expect(state.snapshot$.get().status?.title).toBe(ll.queue.activeOnBattery());
    });

    it('shows the queued wording while a non thermal wait holds the pass', async () => {
        const { state, queueSnapshot, activity } = makeState({ queueItems: allCompletedItems() });
        queueSnapshot.set(new QueueSnapshot(makeQueued(allCompletedItems(), null), [], true, false));
        activity.setPhase(ActivityPhase.Waiting);
        activity.setWait(new ActivityWait(WaitReason.MemoryInsufficient, null, 0, null));

        await state.load(ENCOUNTER_UUID);

        const status = state.snapshot$.get().status;
        expect(status?.title).toBe(ll.queue.queued());
        expect(status?.detail).toBe(ll.queue.queuedDetail());
        expect(status?.isActive()).toBe(false);
    });

    it('starts on the loading snapshot with no stage and no status', async () => {
        const { state, encounterRepository } = makeState();
        const seen: EncounterAnalysisSnapshot[] = [];
        encounterRepository.findOne.mockImplementation(async () => {
            seen.push(state.snapshot$.get());

            return makeEncounter();
        });

        await state.load(ENCOUNTER_UUID);

        expect(seen[0].isLoading).toBe(true);
        expect(seen[0].encounterLabel).toBe('');
        expect(seen[0].stages).toEqual([]);
        expect(seen[0].status).toBeNull();
        expect(seen[0].error).toBeNull();
    });

    it('updates the status when the activity changes after load', async () => {
        const { state, queueSnapshot, activity } = makeState({ queueItems: allCompletedItems() });
        queueSnapshot.set(new QueueSnapshot(makeQueued(allCompletedItems(), null), [], true, false));
        await state.load(ENCOUNTER_UUID);

        activity.setPhase(ActivityPhase.Waiting);
        activity.setWait(new ActivityWait(WaitReason.ProcessingFailed, null, 0, null));

        expect(state.snapshot$.get().status?.title).toBe(ll.queue.retrying());
    });
});
