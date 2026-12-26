/**
 * PatientMatcher tests: the multi-session identity — the repository hands the
 * closest stored patient at the calibrated threshold, the matcher attaches the
 * encounter to it (never a duplicate row), creates a second patient when the
 * repository finds nobody, and an encounter that already carries an explicit
 * patient keeps it untouched.
 */

import type { AppLogger } from '@/Core/AppLogger';
import { Encounter } from '@/Entity/Encounter';
import { Patient } from '@/Entity/Patient';
import { Biocode, SpeakerModelContract } from '@/InferenceModel/SpeakerRecognition';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { PatientRepository } from '@/Repository/PatientRepository';
import { PatientMatcher } from '@/Service/PatientMatcher';

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

const makeEncounter = (patientId: string | null = null): Encounter =>
    new Encounter({ uuid: 'encounter-1', encryptedAudioPaths: ['recordings/encounter-1.dat'], patientId });

const makePatientRepository = (best: { patient: Patient; similarity: number } | null): PatientRepository =>
    ({
        findClosestByBiocode: jest.fn().mockResolvedValue(best),
        persist: jest.fn(async (patient: Patient): Promise<Patient> => patient),
    }) as unknown as PatientRepository;

const makeEncounterRepository = (): EncounterRepository =>
    ({ attachPatient: jest.fn(async (): Promise<void> => {}) }) as unknown as EncounterRepository;

describe('PatientMatcher', () => {
    it('creates a new patient and attaches the encounter when the repository finds nobody', async () => {
        const encounter = makeEncounter();
        const patientRepository = makePatientRepository(null);
        const encounterRepository = makeEncounterRepository();
        const matcher = new PatientMatcher(patientRepository, encounterRepository, makeLogger());

        await matcher.attachMatchingPatient(encounter, new Biocode([0.9, 0.1], 1));

        expect(patientRepository.findClosestByBiocode).toHaveBeenCalledWith(
            expect.any(Biocode),
            PatientMatcher.MULTI_SESSION_MATCH_THRESHOLD,
        );
        expect(patientRepository.persist).toHaveBeenCalledTimes(1);
        const created = (patientRepository.persist as jest.Mock).mock.calls[0][0] as Patient;
        expect(created.getBiocode()).toEqual([0.9, 0.1]);
        expect(created.getBiocodeModelVersion()).toBe(SpeakerModelContract.MODEL_VERSION);
        expect(encounterRepository.attachPatient).toHaveBeenCalledWith(encounter, created.getUuid());
    });

    it('attaches to the best match across sessions without creating a duplicate', async () => {
        const existing = { patient: new Patient({ uuid: 'patient-1', biocode: [0.9, 0.1] }), similarity: 0.97 };
        const encounter = makeEncounter();
        const patientRepository = makePatientRepository(existing);
        const encounterRepository = makeEncounterRepository();
        const matcher = new PatientMatcher(patientRepository, encounterRepository, makeLogger());

        await matcher.attachMatchingPatient(encounter, new Biocode([0.9, 0.1], 1));

        expect(patientRepository.persist).not.toHaveBeenCalled();
        expect(encounterRepository.attachPatient).toHaveBeenCalledWith(encounter, 'patient-1');
    });

    it('keeps the explicit attachment of an encounter without matching or creating', async () => {
        const encounter = makeEncounter('patient-manual');
        const patientRepository = makePatientRepository(null);
        const encounterRepository = makeEncounterRepository();
        const matcher = new PatientMatcher(patientRepository, encounterRepository, makeLogger());

        await matcher.attachMatchingPatient(encounter, new Biocode([0.9, 0.1], 1));

        expect(patientRepository.findClosestByBiocode).not.toHaveBeenCalled();
        expect(patientRepository.persist).not.toHaveBeenCalled();
        expect(encounterRepository.attachPatient).not.toHaveBeenCalled();
    });

    it('pins the calibrated multi-session threshold of the 03/12 mean-normed same-channel campaign', () => {
        expect(PatientMatcher.MULTI_SESSION_MATCH_THRESHOLD).toBe(0.96);
    });
});
