/**
 * PatientMatcher tests: the multi-session identity — a patient biocode closer
 * than the calibrated threshold attaches the encounter to the stored patient
 * (never a duplicate row), a farther biocode creates a second patient, and an
 * encounter that already carries an explicit patient keeps it untouched.
 */

import type { AppLogger } from '@/Core/AppLogger';
import { Encounter } from '@/Entity/Encounter';
import { Patient } from '@/Entity/Patient';
import { Biocode } from '@/InferenceModel/SpeakerRecognition';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { PatientRepository } from '@/Repository/PatientRepository';
import { PatientMatcher } from '@/Service/PatientMatcher';
import dayjs from 'dayjs';

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

const makeEncounter = (patientId: string | null = null): Encounter =>
    new Encounter({ uuid: 'encounter-1', encryptedAudioPaths: ['recordings/encounter-1.dat'], patientId });

const makePatient = (uuid: string, biocode: readonly number[]): Patient => new Patient({ uuid, biocode: [...biocode] });

const makePatientRepository = (patients: readonly Patient[]): PatientRepository =>
    ({
        findAll: jest.fn(async (): Promise<Patient[]> => [...patients]),
        persist: jest.fn(async (patient: Patient): Promise<Patient> => patient),
    }) as unknown as PatientRepository;

const makeEncounterRepository = (): EncounterRepository =>
    ({ attachPatient: jest.fn(async (): Promise<void> => {}) }) as unknown as EncounterRepository;

describe('PatientMatcher', () => {
    it('creates a new patient and attaches the encounter when no stored patient matches', async () => {
        const encounter = makeEncounter();
        const patientRepository = makePatientRepository([]);
        const encounterRepository = makeEncounterRepository();
        const matcher = new PatientMatcher(patientRepository, encounterRepository, makeLogger());

        await matcher.attachMatchingPatient(encounter, new Biocode([0.9, 0.1], 1, dayjs()));

        expect(patientRepository.persist).toHaveBeenCalledTimes(1);
        const created = (patientRepository.persist as jest.Mock).mock.calls[0][0] as Patient;
        expect(created.getBiocode()).toEqual([0.9, 0.1]);
        expect(encounterRepository.attachPatient).toHaveBeenCalledWith(encounter, created.getUuid());
    });

    it('attaches to the same patient across sessions without creating a duplicate', async () => {
        const existing = makePatient('patient-1', [0.9, 0.1]);
        const encounter = makeEncounter();
        const patientRepository = makePatientRepository([existing]);
        const encounterRepository = makeEncounterRepository();
        const matcher = new PatientMatcher(patientRepository, encounterRepository, makeLogger());

        await matcher.attachMatchingPatient(encounter, new Biocode([0.9, 0.1], 1, dayjs()));

        expect(patientRepository.persist).not.toHaveBeenCalled();
        expect(encounterRepository.attachPatient).toHaveBeenCalledWith(encounter, 'patient-1');
    });

    it('creates a second patient when the stored one is another voice', async () => {
        const existing = makePatient('patient-1', [0, 1]);
        const encounter = makeEncounter();
        const patientRepository = makePatientRepository([existing]);
        const encounterRepository = makeEncounterRepository();
        const matcher = new PatientMatcher(patientRepository, encounterRepository, makeLogger());

        await matcher.attachMatchingPatient(encounter, new Biocode([0.9, 0.1], 1, dayjs()));

        expect(patientRepository.persist).toHaveBeenCalledTimes(1);
        const created = (patientRepository.persist as jest.Mock).mock.calls[0][0] as Patient;
        expect(created.getUuid()).not.toBe('patient-1');
        expect(encounterRepository.attachPatient).toHaveBeenCalledWith(encounter, created.getUuid());
        expect(encounterRepository.attachPatient).not.toHaveBeenCalledWith(encounter, 'patient-1');
    });

    it('keeps the explicit attachment of an encounter without matching or creating', async () => {
        const encounter = makeEncounter('patient-manual');
        const patientRepository = makePatientRepository([makePatient('patient-1', [0.9, 0.1])]);
        const encounterRepository = makeEncounterRepository();
        const matcher = new PatientMatcher(patientRepository, encounterRepository, makeLogger());

        await matcher.attachMatchingPatient(encounter, new Biocode([0.9, 0.1], 1, dayjs()));

        expect(patientRepository.findAll).not.toHaveBeenCalled();
        expect(patientRepository.persist).not.toHaveBeenCalled();
        expect(encounterRepository.attachPatient).not.toHaveBeenCalled();
    });
});
