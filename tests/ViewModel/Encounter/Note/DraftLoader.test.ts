import { Encounter, NamedPatient, Patient, SpeakerAttribution, SpeechTurn } from '@/Entity';
import { EncounterNotFoundException } from '@/Exception';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { PatientRepository } from '@/Repository/PatientRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { PatientIdentityReader } from '@/Service/PatientIdentityReader';
import { DraftLoader } from '@/ViewModel/Encounter/Note/DraftLoader';

const TURNS = [new SpeechTurn('turn-1', 0, 1_000, 'Hello', 1, new SpeakerAttribution('patient'))];

const makeLoader = (
    options: { encounter?: Encounter | null; patient?: Patient | null; hasTranscription?: boolean } = {},
): DraftLoader => {
    const encounter =
        options.encounter === undefined
            ? new Encounter({ therapistId: 'therapist-1', uuid: 'enc-1', patientId: 'patient-1' })
            : options.encounter;
    const patient = options.patient === undefined ? new Patient({ uuid: 'patient-1', displayRank: 1 }) : options.patient;

    return new DraftLoader(
        {
            findOne: async () => encounter,
            findTranscription: async () => (options.hasTranscription === false ? null : { getSpeechTurns: () => TURNS }),
        } as unknown as EncounterRepository,
        { findOne: async () => patient } as unknown as PatientRepository,
        { findByEncounter: async () => [] } as unknown as QueueItemRepository,
        { readFor: async () => new NamedPatient('patient-1', 'Lotus') } as unknown as PatientIdentityReader,
    );
};

describe('DraftLoader', () => {
    it('reads the encounter, its subject and its transcript', async () => {
        const loaded = await makeLoader().load('enc-1');

        expect(loaded.encounter.getUuid()).toBe('enc-1');
        expect(loaded.subject).toEqual(new NamedPatient('patient-1', 'Lotus'));
        expect(loaded.speechTurns).toEqual(TURNS);
    });

    it('has no subject without a patient on the encounter', async () => {
        const encounter = new Encounter({ therapistId: 'therapist-1', uuid: 'enc-1' });

        expect((await makeLoader({ encounter }).load('enc-1')).subject).toBeNull();
    });

    it('has no subject when the patient is gone', async () => {
        expect((await makeLoader({ patient: null }).load('enc-1')).subject).toBeNull();
    });

    it('has no speech turn before the transcription', async () => {
        expect((await makeLoader({ hasTranscription: false }).load('enc-1')).speechTurns).toEqual([]);
    });

    it('rejects an unknown encounter', async () => {
        await expect(makeLoader({ encounter: null }).load('enc-1')).rejects.toThrow(EncounterNotFoundException);
    });
});
