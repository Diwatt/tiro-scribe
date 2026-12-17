import type { AppLogger } from '@/Core/AppLogger';
import { DevSetupState } from '@/DevConsole/State/DevSetupState';
import type { SyntheticMicrophoneState } from '@/DevConsole/State/SyntheticMicrophoneState';
import { DevTherapistEnrollmentStatus } from '@/DevConsole/Value/DevSetupSnapshot';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { TherapistRepository } from '@/Repository/TherapistRepository';

const logger = { debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger;

const makeTherapist = (biocode: readonly number[], farVector: readonly number[] = []) =>
    ({
        getBiocode: () => biocode,
        getFarVector: () => farVector,
    }) as never;

const makeState = (therapist: unknown, nbEncounters: number, synthetic: { isArmed: boolean; summary: string | null }): DevSetupState =>
    new DevSetupState(
        { findCurrent: jest.fn(async () => therapist) } as unknown as TherapistRepository,
        { listAll: jest.fn(async () => Array.from({ length: nbEncounters })) } as unknown as EncounterRepository,
        {
            isArmed: { get: () => synthetic.isArmed },
            armedSummary: { get: () => synthetic.summary },
        } as unknown as SyntheticMicrophoneState,
        logger,
    );

describe('DevSetupState', () => {
    it('reports an absent therapist, the encounter count and a disarmed microphone', async () => {
        const state = makeState(null, 3, { isArmed: false, summary: null });

        await state.load();

        const snapshot = state.state$.get();
        expect(snapshot.therapistStatus).toBe(DevTherapistEnrollmentStatus.Absent);
        expect(snapshot.nbEncounters).toBe(3);
        expect(snapshot.syntheticSummary).toBeNull();
        expect(snapshot.error).toBeNull();
    });

    it('reports close-only enrollment', async () => {
        const state = makeState(makeTherapist([0.1, 0.2]), 0, { isArmed: false, summary: null });

        await state.load();

        expect(state.state$.therapistStatus.get()).toBe(DevTherapistEnrollmentStatus.Close);
    });

    it('reports close + far enrollment and the armed synthetic fixture', async () => {
        const state = makeState(makeTherapist([0.1], [0.3]), 1, {
            isArmed: true,
            summary: 'podcast_16k.wav · x10',
        });

        await state.load();

        const snapshot = state.state$.get();
        expect(snapshot.therapistStatus).toBe(DevTherapistEnrollmentStatus.CloseFar);
        expect(snapshot.syntheticSummary).toBe('podcast_16k.wav · x10');
    });

    it('keeps an error in the state when the repositories fail', async () => {
        const state = new DevSetupState(
            { findCurrent: jest.fn(async () => { throw new Error('db locked'); }) } as unknown as TherapistRepository,
            { listAll: jest.fn(async () => []) } as unknown as EncounterRepository,
            {
                isArmed: { get: () => false },
                armedSummary: { get: () => null },
            } as unknown as SyntheticMicrophoneState,
            logger,
        );

        await state.load();

        expect(state.state$.error.get()).toContain('db locked');
    });
});
