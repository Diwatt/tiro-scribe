jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

const mockEncounterRepository = { findOne: jest.fn() };
const mockTranscriptionRepository = { findOne: jest.fn() };

jest.mock('@/Database/Database', () => ({
    Database: {
        getEntityManager: () => ({
            getRepository: (entityClass: { name: string }) =>
                entityClass.name === 'Encounter' ? mockEncounterRepository : mockTranscriptionRepository,
        }),
    },
}));

import { Speaker } from '@/Components/Kit';
import { AppLogger } from '@/Core/AppLogger';
import { EncounterDetailState } from '@/State/EncounterDetailState';
import dayjs from 'dayjs';
import { Encounter, SpeechTurn, Transcription } from '@/Entity';

const mockLogger = {
    debug: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
} as unknown as AppLogger;

const ENCOUNTER_UUID = '11111111-2222-3333-4444-555555555555';

const makeEncounter = (): Encounter =>
    new Encounter({
        uuid: ENCOUNTER_UUID,
        createdAt: dayjs.utc('2026-11-04T10:30:00.000Z'),
        totalDuration: 3_120_000,
    });

const makeSpeechTurn = (speakerLabel: string, startTimeMs: number, text: string): SpeechTurn =>
    new SpeechTurn(`turn-${startTimeMs}`, startTimeMs, startTimeMs + 1_500, text, speakerLabel, 0.9);

const loadWithTurns = async (speechTurns: SpeechTurn[]): Promise<EncounterDetailState> => {
    mockEncounterRepository.findOne.mockResolvedValue(makeEncounter());
    mockTranscriptionRepository.findOne.mockResolvedValue(
        new Transcription({ encounterId: ENCOUNTER_UUID, speechTurns }),
    );
    const state = new EncounterDetailState(mockLogger);
    await state.load(ENCOUNTER_UUID);

    return state;
};

describe('EncounterDetailState', () => {
    describe('load', () => {
        it('maps a therapist speech turn to a Speaker.Therapist line with a mm:ss time', async () => {
            const state = await loadWithTurns([makeSpeechTurn('therapist', 134_000, 'How has the week been?')]);

            expect(mockEncounterRepository.findOne).toHaveBeenCalledWith({ uuid: ENCOUNTER_UUID });
            expect(mockTranscriptionRepository.findOne).toHaveBeenCalledWith({ encounterId: ENCOUNTER_UUID });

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

        it('titles the fiche from the encounter creation date with rank 1', async () => {
            const state = await loadWithTurns([]);

            const snapshot = state.snapshot$.get();
            expect(snapshot.rank).toBe(1);
            expect(snapshot.patientName).toBe('Subject');
            expect(snapshot.title).toBe('Wednesday 4 Nov · 10:30');
        });

        it('keeps empty lines when the encounter has no transcription yet', async () => {
            mockEncounterRepository.findOne.mockResolvedValue(makeEncounter());
            mockTranscriptionRepository.findOne.mockResolvedValue(null);
            const state = new EncounterDetailState(mockLogger);
            await state.load(ENCOUNTER_UUID);

            const snapshot = state.snapshot$.get();
            expect(snapshot.lines).toHaveLength(0);
            expect(snapshot.error).toBeNull();
            expect(snapshot.isLoading).toBe(false);
        });

        it('reports a missing encounter as a snapshot error', async () => {
            mockEncounterRepository.findOne.mockResolvedValue(null);
            const state = new EncounterDetailState(mockLogger);
            await state.load(ENCOUNTER_UUID);

            const snapshot = state.snapshot$.get();
            expect(snapshot.error).toContain('Encounter not found');
            expect(snapshot.isLoading).toBe(false);
        });

        it('reports repository failures as a snapshot error', async () => {
            mockEncounterRepository.findOne.mockRejectedValue(new Error('disk failure'));
            const state = new EncounterDetailState(mockLogger);
            await state.load(ENCOUNTER_UUID);

            const snapshot = state.snapshot$.get();
            expect(snapshot.error).toBe('disk failure');
            expect(snapshot.isLoading).toBe(false);
        });
    });
});
