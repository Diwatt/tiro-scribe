jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import { Speaker } from '@/Components/Kit';
import { AppLogger } from '@/Core/AppLogger';
import { QueueStatusKind } from '@/Pipeline';
import type { PipelineLifecycle } from '@/Pipeline';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { EncounterDetailState } from '@/State/EncounterDetailState';
import { Localization } from '@/Localization';
import dayjs from 'dayjs';
import { Encounter, QueueItem, QueueItemStatus, SpeechTurn, StepKey, Transcription } from '@/Entity';

const mockLogger = {
    debug: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
} as unknown as AppLogger;

const encounterRepositoryMock = {
    findOne: jest.fn(),
    findTranscriptionOf: jest.fn(),
};

const queueItemRepositoryMock = {
    findByEncounter: jest.fn(),
};

let drainFinishedListener: ((nbUnits: number) => void) | null = null;
let unsubscribeDrainFinished: jest.Mock | null = null;

const pipelineLifecycleMock = (): PipelineLifecycle =>
    ({
        onDrainFinished: jest.fn((listener: (nbUnits: number) => void): (() => void) => {
            drainFinishedListener = listener;
            unsubscribeDrainFinished = jest.fn(() => {
                drainFinishedListener = null;
            });

            return unsubscribeDrainFinished;
        }),
    }) as unknown as PipelineLifecycle;

const tick = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 0));
};

const ENCOUNTER_UUID = '11111111-2222-3333-4444-555555555555';

const makeEncounter = (): Encounter =>
    new Encounter({
        uuid: ENCOUNTER_UUID,
        createdAt: dayjs.utc('2026-11-04T10:30:00.000Z'),
        totalDuration: 3_120_000,
    });

const makeSpeechTurn = (speakerLabel: string, startTimeMs: number, text: string): SpeechTurn =>
    new SpeechTurn(`turn-${startTimeMs}`, startTimeMs, startTimeMs + 1_500, text, speakerLabel, 0.9);

const buildState = (): EncounterDetailState =>
    new EncounterDetailState(
        mockLogger,
        encounterRepositoryMock as unknown as EncounterRepository,
        queueItemRepositoryMock as unknown as QueueItemRepository,
        pipelineLifecycleMock(),
        new Localization(),
    );

const loadWithTurns = async (speechTurns: SpeechTurn[]): Promise<EncounterDetailState> => {
    encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
    encounterRepositoryMock.findTranscriptionOf.mockResolvedValue(
        new Transcription({ encounterId: ENCOUNTER_UUID, speechTurns }),
    );
    queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
    const state = buildState();
    await state.load(ENCOUNTER_UUID);

    return state;
};

describe('EncounterDetailState', () => {
    describe('load', () => {
        it('maps a therapist speech turn to a Speaker.Therapist line with a mm:ss time', async () => {
            const state = await loadWithTurns([makeSpeechTurn('therapist', 134_000, 'How has the week been?')]);

            expect(encounterRepositoryMock.findOne).toHaveBeenCalledWith({ uuid: ENCOUNTER_UUID });

            const snapshot = state.snapshot$.get();
            expect(snapshot.error).toBeNull();
            expect(snapshot.isLoading).toBe(false);
            expect(snapshot.lines).toHaveLength(1);
            expect(snapshot.lines[0].speaker).toBe(Speaker.Therapist);
            expect(snapshot.lines[0].time).toBe('02:14');
        });

        it('maps patient and unassigned speech turns to Speaker.Patient', async () => {
            const state = await loadWithTurns([
                makeSpeechTurn('patient', 10_000, 'Rather better.'),
                makeSpeechTurn('unassigned', 20_000, 'I sleep more.'),
            ]);

            const snapshot = state.snapshot$.get();
            expect(snapshot.lines).toHaveLength(2);
            expect(snapshot.lines[0].speaker).toBe(Speaker.Patient);
            expect(snapshot.lines[1].speaker).toBe(Speaker.Patient);
        });

        it('pads sub-ten-second times and keeps minutes above 59 readable', async () => {
            const state = await loadWithTurns([
                makeSpeechTurn('patient', 5_000, 'Early turn.'),
                makeSpeechTurn('patient', 3_661_000, 'Late turn.'),
            ]);

            const snapshot = state.snapshot$.get();
            expect(snapshot.lines[0].time).toBe('00:05');
            expect(snapshot.lines[1].time).toBe('61:01');
        });

        it('builds a neutral voice without measures, shift or habit', async () => {
            const state = await loadWithTurns([]);

            const snapshot = state.snapshot$.get();
            expect(snapshot.voice.measures).toHaveLength(0);
            expect(snapshot.voice.getNbOutOfHabit()).toBe(0);
            expect(snapshot.voice.jointShift).toBeNull();
            expect(snapshot.voice.rejected).toHaveLength(0);
            expect(snapshot.voice.pitch.values).toHaveLength(0);
            expect(snapshot.voice.pitch.scaleMin).toBe(0);
            expect(snapshot.voice.pitch.scaleMax).toBe(0);
            expect(snapshot.voice.status.hasHabit()).toBe(false);
            expect(snapshot.voice.durationMinutes).toBe(52);
            expect(snapshot.duration).toBe('52 min');
        });

        it('titles the fiche from the encounter creation date', async () => {
            const state = await loadWithTurns([]);

            const snapshot = state.snapshot$.get();
            expect(snapshot.patientName).toBe('Subject');
            expect(snapshot.title).toBe('Wednesday 4 Nov · 10:30');
        });

        it('keeps empty lines when the encounter has no transcription yet', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscriptionOf.mockResolvedValue(null);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            const state = buildState();
            await state.load(ENCOUNTER_UUID);

            const snapshot = state.snapshot$.get();
            expect(snapshot.lines).toHaveLength(0);
            expect(snapshot.queueStatus).toBe(QueueStatusKind.Waiting);
            expect(snapshot.error).toBeNull();
            expect(snapshot.isLoading).toBe(false);
        });

        it('a half-processed queue shows the encounter processing, never transcribed', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscriptionOf.mockResolvedValue(
                new Transcription({ encounterId: ENCOUNTER_UUID, speechTurns: [makeSpeechTurn('patient', 10_000, 'Rather better.')] }),
            );
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Vad, status: QueueItemStatus.Completed }),
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Windowing, status: QueueItemStatus.Pending }),
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Asr, status: QueueItemStatus.Pending }),
            ]);
            const state = buildState();
            await state.load(ENCOUNTER_UUID);

            const snapshot = state.snapshot$.get();
            expect(snapshot.queueStatus).toBe(QueueStatusKind.Processing);
        });

        it('a fully completed queue shows the encounter transcribed', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscriptionOf.mockResolvedValue(null);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Vad, status: QueueItemStatus.Completed }),
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Windowing, status: QueueItemStatus.Completed }),
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Asr, status: QueueItemStatus.Completed }),
            ]);
            const state = buildState();

            await state.load(ENCOUNTER_UUID);

            expect(state.snapshot$.get().queueStatus).toBe(QueueStatusKind.Transcribed);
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

        it('a finished drain rereads the queue without reopening the fiche', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscriptionOf.mockResolvedValue(null);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Vad, status: QueueItemStatus.Completed }),
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Windowing, status: QueueItemStatus.Pending }),
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Asr, status: QueueItemStatus.Pending }),
            ]);
            const state = buildState();
            await state.load(ENCOUNTER_UUID);
            expect(state.snapshot$.get().queueStatus).toBe(QueueStatusKind.Processing);

            // the drain finishes while the fiche stays open: the same queue now reads completed
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Vad, status: QueueItemStatus.Completed }),
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Windowing, status: QueueItemStatus.Completed }),
                new QueueItem({ encounterId: ENCOUNTER_UUID, step: StepKey.Asr, status: QueueItemStatus.Completed }),
            ]);
            drainFinishedListener?.(0);
            await tick();

            expect(state.snapshot$.get().queueStatus).toBe(QueueStatusKind.Transcribed);
            expect(state.snapshot$.get().isLoading).toBe(false);
        });

        it('dispose stops listening to the pipeline', async () => {
            encounterRepositoryMock.findOne.mockResolvedValue(makeEncounter());
            encounterRepositoryMock.findTranscriptionOf.mockResolvedValue(null);
            queueItemRepositoryMock.findByEncounter.mockResolvedValue([]);
            const state = buildState();
            await state.load(ENCOUNTER_UUID);
            expect(drainFinishedListener).not.toBeNull();

            state.dispose();

            expect(unsubscribeDrainFinished).toHaveBeenCalled();
            expect(drainFinishedListener).toBeNull();
        });
    });
});
