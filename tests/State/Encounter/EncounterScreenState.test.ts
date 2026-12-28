jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import { AppLogger } from '@/Core/AppLogger';
import { EncounterProcessingStatusKind } from '@/Pipeline';
import type {
    EncounterProsodyComparator,
    EncounterProsodyComparison,
    PipelineLifecycle,
    VoiceHistory,
    VoiceHistoryLoader,
} from '@/Pipeline';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { PatientRepository } from '@/Repository/PatientRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { EncounterScreenState } from '@/State/Encounter/EncounterScreenState';
import dayjs from 'dayjs';
import { Encounter, EncounterSummary, Patient, QueueItem, QueueItemStatus, SpeechTurn, StepKey, Transcription } from '@/Entity';
import { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import { CursorUnit } from '@/Entity/Value/CursorUnit';

const mockLogger = {
    debug: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
} as unknown as AppLogger;

const encounterRepositoryMock = {
    findOne: jest.fn(),
    findTranscription: jest.fn(),
    findEncounterSummary: jest.fn(async (): Promise<EncounterSummary | null> => null),
    getRankForPatient: jest.fn(async (): Promise<number | null> => null),
};

const patientRepositoryMock = {
    findOne: jest.fn(async (): Promise<Patient | null> => null),
    getCreationRankOf: jest.fn(async (): Promise<number | null> => null),
};

const queueItemRepositoryMock = {
    findByEncounter: jest.fn(),
    findByEncounterAndStep: jest.fn(),
    persist: jest.fn(),
};

const prosodyComparatorMock = {
    compare: jest.fn(async (): Promise<EncounterProsodyComparison | null> => null),
};

const voiceHistoryLoaderMock = {
    load: jest.fn(async (): Promise<VoiceHistory | null> => null),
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

const tick = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 0));
};

const ENCOUNTER_UUID = '11111111-2222-3333-4444-555555555555';

const makeEncounter = (patientId: string | null = null): Encounter =>
    new Encounter({ therapistId: 'therapist-1',
        uuid: ENCOUNTER_UUID,
        patientId,
        createdAt: dayjs.utc('2026-11-04T10:30:00.000Z'),
        totalDuration: 3_120_000,
    });

const makeSpeechTurn = (speakerLabel: string, startTimeMs: number, text: string): SpeechTurn =>
    new SpeechTurn(`turn-${startTimeMs}`, startTimeMs, startTimeMs + 1_500, text, speakerLabel, 0.9);

const buildState = (): EncounterScreenState =>
    new EncounterScreenState(
        mockLogger,
        encounterRepositoryMock as unknown as EncounterRepository,
        patientRepositoryMock as unknown as PatientRepository,
        queueItemRepositoryMock as unknown as QueueItemRepository,
        pipelineLifecycleMock(),
        prosodyComparatorMock as unknown as EncounterProsodyComparator,
        voiceHistoryLoaderMock as unknown as VoiceHistoryLoader,
    );

describe('EncounterScreenState', () => {
    describe('load', () => {
        it('exposes the loaded encounter and its raw speech turns', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscription.mockResolvedValue(
                new Transcription({
                    encounterId: ENCOUNTER_UUID,
                    speechTurns: [makeSpeechTurn('therapist', 134_000, 'How has the week been?')],
                }),
            );
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            const state = buildState();
            await state.load(ENCOUNTER_UUID);

            expect(encounterRepositoryMock.findOne).toHaveBeenCalledWith({ uuid: ENCOUNTER_UUID });

            const snapshot = state.snapshot$.get();
            expect(snapshot.error).toBeNull();
            expect(snapshot.isLoading).toBe(false);
            expect(snapshot.encounter?.getUuid()).toBe(ENCOUNTER_UUID);
            expect(snapshot.speechTurns).toHaveLength(1);
            expect(snapshot.speechTurns[0].speakerLabel).toBe('therapist');
            expect(snapshot.speechTurns[0].text).toBe('How has the week been?');
            expect(snapshot.speechTurns[0].startTime).toBe(134_000);
            expect(snapshot.queueStatus).toBe(EncounterProcessingStatusKind.Waiting);
        });

        it('exposes the persisted clinical summary', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscription.mockResolvedValue(null);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            const summary = new EncounterSummary({
                encounterId: ENCOUNTER_UUID,
                text: 'Le patient dort mal.',
                isComplete: true,
            });
            encounterRepositoryMock.findEncounterSummary.mockResolvedValueOnce(summary);
            const state = buildState();

            await state.load(ENCOUNTER_UUID);

            expect(encounterRepositoryMock.findEncounterSummary).toHaveBeenCalledWith(ENCOUNTER_UUID);
            expect(state.snapshot$.get().summary).toBe(summary);
        });

        it('exposes the prosody report of the encounter', async () => {
            const encounter = makeEncounter();
            encounterRepositoryMock.findOne.mockResolvedValue(encounter);
            encounterRepositoryMock.findTranscription.mockResolvedValue(null);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            const report = { measures: [] } as unknown as EncounterProsodyComparison;
            prosodyComparatorMock.compare.mockResolvedValueOnce(report);
            const state = buildState();

            await state.load(ENCOUNTER_UUID);

            expect(prosodyComparatorMock.compare).toHaveBeenCalledWith(encounter);
            expect(state.snapshot$.get().prosody).toBe(report);
        });

        it('keeps the fiche readable when the prosody cannot be read', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscription.mockResolvedValue(null);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            prosodyComparatorMock.compare.mockRejectedValueOnce(new Error('no prosody rows'));
            const state = buildState();

            await state.load(ENCOUNTER_UUID);

            const snapshot = state.snapshot$.get();
            expect(snapshot.prosody).toBeNull();
            expect(snapshot.error).toBeNull();
            expect(mockLogger.warn).toHaveBeenCalledWith('[EncounterScreenState] prosody unreadable', {
                uuid: ENCOUNTER_UUID,
                message: 'no prosody rows',
            });
        });

        it('exposes the voice history alongside the prosody report', async () => {
            const encounter = makeEncounter();
            encounterRepositoryMock.findOne.mockResolvedValue(encounter);
            encounterRepositoryMock.findTranscription.mockResolvedValue(null);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            voiceHistoryLoaderMock.load.mockResolvedValueOnce('history' as unknown as VoiceHistory);
            const state = buildState();

            await state.load(ENCOUNTER_UUID);

            expect(voiceHistoryLoaderMock.load).toHaveBeenCalledWith(encounter, expect.any(Array));
            expect(state.snapshot$.get().voiceHistory).toBe('history');
        });

        it('keeps the fiche readable when the voice history cannot be read', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscription.mockResolvedValue(null);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            voiceHistoryLoaderMock.load.mockRejectedValueOnce(new Error('history failed'));
            const state = buildState();

            await state.load(ENCOUNTER_UUID);

            const snapshot = state.snapshot$.get();
            expect(snapshot.error).toBeNull();
            expect(snapshot.voiceHistory).toBeNull();
        });

        it('exposes the patient creation rank that names the fiche subject', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter('patient-a'));
            encounterRepositoryMock.findTranscription.mockResolvedValue(null);
            patientRepositoryMock.getCreationRankOf.mockResolvedValueOnce(4);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            const state = buildState();

            await state.load(ENCOUNTER_UUID);

            expect(patientRepositoryMock.getCreationRankOf).toHaveBeenCalledWith('patient-a');
            expect(state.snapshot$.get().patientRank).toBe(4);
        });

        it('keeps the patient rank null when the encounter has no patient', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscription.mockResolvedValue(null);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            const state = buildState();

            await state.load(ENCOUNTER_UUID);

            expect(patientRepositoryMock.getCreationRankOf).not.toHaveBeenCalled();
            expect(state.snapshot$.get().patientRank).toBeNull();
        });

        it('keeps the patient rank null when the patient is unknown', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter('patient-missing'));
            encounterRepositoryMock.findTranscription.mockResolvedValue(null);
            patientRepositoryMock.getCreationRankOf.mockResolvedValueOnce(null);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            const state = buildState();

            await state.load(ENCOUNTER_UUID);

            expect(state.snapshot$.get().patientRank).toBeNull();
        });

        it('exposes the memorable label of the encounter patient', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter('patient-a'));
            encounterRepositoryMock.findTranscription.mockResolvedValue(null);
            patientRepositoryMock.findOne.mockResolvedValueOnce(
                new Patient({ uuid: 'patient-a', displayRank: 4, memorableLabel: 'L\'homme aux loups' }),
            );
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            const state = buildState();

            await state.load(ENCOUNTER_UUID);

            expect(patientRepositoryMock.findOne).toHaveBeenCalledWith({ uuid: 'patient-a' });
            expect(state.snapshot$.get().patientMemorableLabel).toBe('L\'homme aux loups');
        });

        it('keeps the memorable label null when the encounter has no patient', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscription.mockResolvedValue(null);
            patientRepositoryMock.findOne.mockClear();
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            const state = buildState();

            await state.load(ENCOUNTER_UUID);

            expect(patientRepositoryMock.findOne).not.toHaveBeenCalled();
            expect(state.snapshot$.get().patientMemorableLabel).toBeNull();
        });

        it('keeps the memorable label null when the patient is unknown', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter('patient-missing'));
            encounterRepositoryMock.findTranscription.mockResolvedValue(null);
            patientRepositoryMock.findOne.mockResolvedValueOnce(null);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            const state = buildState();

            await state.load(ENCOUNTER_UUID);

            expect(state.snapshot$.get().patientMemorableLabel).toBeNull();
        });

        it('exposes the encounter rank its patient reached', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscription.mockResolvedValue(null);
            encounterRepositoryMock.getRankForPatient.mockResolvedValueOnce(12);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            const state = buildState();

            await state.load(ENCOUNTER_UUID);

            expect(state.snapshot$.get().rank).toBe(12);
        });

        it('keeps the rank null while no patient is attached', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscription.mockResolvedValue(null);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            const state = buildState();

            await state.load(ENCOUNTER_UUID);

            expect(state.snapshot$.get().rank).toBeNull();
        });

        it('keeps empty turns when the encounter has no transcription yet', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscription.mockResolvedValue(null);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            const state = buildState();
            await state.load(ENCOUNTER_UUID);

            const snapshot = state.snapshot$.get();
            expect(snapshot.speechTurns).toHaveLength(0);
            expect(snapshot.queueStatus).toBe(EncounterProcessingStatusKind.Waiting);
            expect(snapshot.error).toBeNull();
            expect(snapshot.isLoading).toBe(false);
        });

        it('a half-processed queue shows the encounter processing, never transcribed', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscription.mockResolvedValue(
                new Transcription({ encounterId: ENCOUNTER_UUID, speechTurns: [makeSpeechTurn('patient', 10_000, 'Rather better.')] }),
            );
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Vad, status: QueueItemStatus.Completed }),
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Segmenting, status: QueueItemStatus.Pending }),
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Asr, status: QueueItemStatus.Pending }),
            ]);
            const state = buildState();
            await state.load(ENCOUNTER_UUID);

            expect(state.snapshot$.get().queueStatus).toBe(EncounterProcessingStatusKind.Processing);
        });

        it('a fully completed queue shows the encounter transcribed', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscription.mockResolvedValue(null);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Vad, status: QueueItemStatus.Completed }),
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Segmenting, status: QueueItemStatus.Completed }),
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Asr, status: QueueItemStatus.Completed }),
            ]);
            const state = buildState();

            await state.load(ENCOUNTER_UUID);

            expect(state.snapshot$.get().queueStatus).toBe(EncounterProcessingStatusKind.Transcribed);
        });

        it('reports a missing encounter as a snapshot error', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(null);
            const state = buildState();
            await state.load(ENCOUNTER_UUID);

            const snapshot = state.snapshot$.get();
            expect(snapshot.error).toContain('Encounter not found');
            expect(snapshot.isLoading).toBe(false);
        });

        it('reports repository failures as a snapshot error', async () => {
            encounterRepositoryMock.findOne.mockRejectedValue(new Error('disk failure'));
            const state = buildState();
            await state.load(ENCOUNTER_UUID);

            const snapshot = state.snapshot$.get();
            expect(snapshot.error).toBe('disk failure');
            expect(snapshot.isLoading).toBe(false);
        });

        it('a finished pass rereads the queue without reopening the fiche', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscription.mockResolvedValue(null);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Vad, status: QueueItemStatus.Completed }),
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Segmenting, status: QueueItemStatus.Pending }),
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Asr, status: QueueItemStatus.Pending }),
            ]);
            const state = buildState();
            await state.load(ENCOUNTER_UUID);
            expect(state.snapshot$.get().queueStatus).toBe(EncounterProcessingStatusKind.Processing);

            // the processing finishes while the fiche stays open: the same queue now reads completed
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Vad, status: QueueItemStatus.Completed }),
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Segmenting, status: QueueItemStatus.Completed }),
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Asr, status: QueueItemStatus.Completed }),
            ]);
            processingFinishedListener?.(0);
            await tick();

            expect(state.snapshot$.get().queueStatus).toBe(EncounterProcessingStatusKind.Transcribed);
            expect(state.snapshot$.get().isLoading).toBe(false);
        });

        it('dispose stops listening to the pipeline', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscription.mockResolvedValue(null);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            const state = buildState();
            await state.load(ENCOUNTER_UUID);
            expect(processingFinishedListener).not.toBeNull();

            state.dispose();

            expect(unsubscribeProcessingFinished).toHaveBeenCalled();
            expect(processingFinishedListener).toBeNull();
        });
    });

    describe('requestSummaryNow', () => {
        it('creates the missing summary item with the Now pace and wakes the loop', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscription.mockResolvedValue(null);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            queueItemRepositoryMock.findByEncounterAndStep.mockResolvedValue(null);
            const state = buildState();

            await state.requestSummaryNow(ENCOUNTER_UUID);

            expect(queueItemRepositoryMock.persist).toHaveBeenCalledTimes(1);
            const item = queueItemRepositoryMock.persist.mock.calls[0][0] as QueueItem;
            expect(item.getStep()).toBe(StepKey.EncounterSummary);
            expect(item.getExecutionMode()).toBe(ExecutionMode.Now);
            expect(state.snapshot$.get().error).toBeNull();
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
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscription.mockResolvedValue(null);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            queueItemRepositoryMock.findByEncounterAndStep.mockResolvedValue(stuck);
            const state = buildState();

            await state.requestSummaryNow(ENCOUNTER_UUID);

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
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscription.mockResolvedValue(null);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            queueItemRepositoryMock.findByEncounterAndStep.mockResolvedValue(done);
            const state = buildState();

            await state.requestSummaryNow(ENCOUNTER_UUID);

            expect(done.getExecutionMode()).toBe(ExecutionMode.Background);
            expect(queueItemRepositoryMock.persist).not.toHaveBeenCalled();
        });
    });
});
