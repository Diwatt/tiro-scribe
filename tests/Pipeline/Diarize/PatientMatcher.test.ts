/**
 * PatientMatcher v2 tests: the calibrated CAM++ 250f thresholds separate silent
 * attachment, the grey zone proposing one candidate and a new provisional
 * voice; the first app subject is confirmed without asking; the session weight
 * travels with the cumulative biocode update.
 */

import type { AppLogger } from '@/Core/AppLogger';
import { Encounter } from '@/Entity/Encounter';
import { Patient } from '@/Entity/Patient';
import { Biocode, SpeakerModelContract } from '@/InferenceModel/SpeakerRecognition';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { PatientRepository } from '@/Repository/PatientRepository';
import { PatientCandidate } from '@/Repository/Value/PatientCandidate';
import { PatientMatcher } from '@/Pipeline/Diarize/PatientMatcher';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const makeEncounter = (patientId: string | null = null): Encounter =>
    new Encounter({ therapistId: 'therapist-1', uuid: 'encounter-1', encryptedAudioPaths: ['recordings/encounter-1.dat'], patientId });

const makePatient = (uuid: string): Patient =>
    new Patient({ uuid, biocode: [0.9, 0.1], biocodeModelVersion: SpeakerModelContract.MODEL_VERSION });

const makeCandidate = (uuid: string, similarity: number): PatientCandidate =>
    new PatientCandidate(makePatient(uuid), similarity);

const makePatientRepository = (options: {
    hasConfirmed?: boolean;
    candidates?: PatientCandidate[];
    nextDisplayRank?: number;
} = {}): PatientRepository =>
    ({
        findCandidatesByBiocode: jest.fn().mockResolvedValue(options.candidates ?? []),
        getNextDisplayRank: jest.fn().mockResolvedValue(options.nextDisplayRank ?? 1),
        hasConfirmedCompatiblePatient: jest.fn().mockResolvedValue(options.hasConfirmed ?? false),
        mergeConfirmedBiocode: jest.fn(async (): Promise<void> => {}),
        persist: jest.fn(async (patient: Patient): Promise<Patient> => patient),
    }) as unknown as PatientRepository;

const makeEncounterRepository = (): EncounterRepository =>
    ({ attachPatient: jest.fn(async (): Promise<void> => {}) }) as unknown as EncounterRepository;

const attach = (matcher: PatientMatcher, encounter: Encounter, patientSpeechMs = 0): Promise<void> =>
    matcher.attachMatchingPatient(encounter, new Biocode([0.9, 0.1], 1), patientSpeechMs);

describe('PatientMatcher thresholds', () => {
    it('pins the calibrated CAM++ 250f thresholds', () => {
        expect(PatientMatcher.AUTO_ATTACH_THRESHOLD).toBe(0.82);
        expect(PatientMatcher.AUTO_ATTACH_MIN_MARGIN).toBe(0.15);
        expect(PatientMatcher.CANDIDATE_FLOOR).toBe(0.55);
        expect(PatientMatcher.CANDIDATE_MIN_MARGIN).toBe(0.05);
    });
});

describe('PatientMatcher first subject and explicit attachment', () => {
    it('keeps the explicit attachment of an encounter without matching or creating', async () => {
        const encounter = makeEncounter('patient-manual');
        const patientRepository = makePatientRepository();
        const encounterRepository = makeEncounterRepository();
        const matcher = new PatientMatcher(patientRepository, encounterRepository, makeLogger());

        await attach(matcher, encounter);

        expect(patientRepository.hasConfirmedCompatiblePatient).not.toHaveBeenCalled();
        expect(patientRepository.findCandidatesByBiocode).not.toHaveBeenCalled();
        expect(patientRepository.persist).not.toHaveBeenCalled();
        expect(encounterRepository.attachPatient).not.toHaveBeenCalled();
    });

    it('creates the first subject confirmed without asking and carries its speech weight', async () => {
        const encounter = makeEncounter();
        const patientRepository = makePatientRepository({ hasConfirmed: false, nextDisplayRank: 1 });
        const encounterRepository = makeEncounterRepository();
        const matcher = new PatientMatcher(patientRepository, encounterRepository, makeLogger());

        await attach(matcher, encounter, 12_500);

        expect(patientRepository.findCandidatesByBiocode).not.toHaveBeenCalled();
        expect(patientRepository.persist).toHaveBeenCalledTimes(1);
        const created = (patientRepository.persist as jest.Mock).mock.calls[0][0] as Patient;
        expect(created.getBiocode()).toEqual([0.9, 0.1]);
        expect(created.getBiocodeModelVersion()).toBe(SpeakerModelContract.MODEL_VERSION);
        expect(created.getIsConfirmed()).toBe(true);
        expect(created.getDisplayRank()).toBe(1);
        expect(created.getBiocodeWeight()).toBe(12.5);
        expect(encounterRepository.attachPatient).toHaveBeenCalledWith(encounter, created.getUuid(), null);
        expect(patientRepository.mergeConfirmedBiocode).not.toHaveBeenCalled();
    });

    it('falls back to a one-session weight when the speech duration is unavailable', async () => {
        const patientRepository = makePatientRepository({ hasConfirmed: false });
        const matcher = new PatientMatcher(patientRepository, makeEncounterRepository(), makeLogger());

        await attach(matcher, makeEncounter(), 0);

        const created = (patientRepository.persist as jest.Mock).mock.calls[0][0] as Patient;
        expect(created.getBiocodeWeight()).toBe(1);
    });
});

describe('PatientMatcher silent attachment', () => {
    it('attaches silently above the auto threshold with no second candidate and merges the biocode', async () => {
        const encounter = makeEncounter();
        const best = makeCandidate('patient-1', 0.9);
        const patientRepository = makePatientRepository({ hasConfirmed: true, candidates: [best] });
        const encounterRepository = makeEncounterRepository();
        const matcher = new PatientMatcher(patientRepository, encounterRepository, makeLogger());
        const biocode = new Biocode([0.9, 0.1], 1);

        await matcher.attachMatchingPatient(encounter, biocode, 180_000);

        expect(patientRepository.findCandidatesByBiocode).toHaveBeenCalledWith(expect.any(Biocode), 0.55, 2);
        expect(encounterRepository.attachPatient).toHaveBeenCalledWith(encounter, 'patient-1', null);
        expect(patientRepository.mergeConfirmedBiocode).toHaveBeenCalledWith(best.patient, biocode, 180);
        expect(patientRepository.persist).not.toHaveBeenCalled();
    });

    it('attaches silently when the best candidate clears the auto margin over the second', async () => {
        const encounter = makeEncounter();
        const best = makeCandidate('patient-1', 0.9);
        const second = makeCandidate('patient-2', 0.7);
        const patientRepository = makePatientRepository({ hasConfirmed: true, candidates: [best, second] });
        const encounterRepository = makeEncounterRepository();
        const matcher = new PatientMatcher(patientRepository, encounterRepository, makeLogger());

        await attach(matcher, encounter, 60_000);

        expect(encounterRepository.attachPatient).toHaveBeenCalledWith(encounter, 'patient-1', null);
        expect(patientRepository.persist).not.toHaveBeenCalled();
    });

    it('falls into the grey zone when the auto margin is too small, naming the best candidate', async () => {
        const encounter = makeEncounter();
        const best = makeCandidate('patient-1', 0.9);
        const second = makeCandidate('patient-2', 0.8);
        const patientRepository = makePatientRepository({ hasConfirmed: true, candidates: [best, second], nextDisplayRank: 4 });
        const encounterRepository = makeEncounterRepository();
        const matcher = new PatientMatcher(patientRepository, encounterRepository, makeLogger());

        await attach(matcher, encounter, 30_000);

        expect(patientRepository.mergeConfirmedBiocode).not.toHaveBeenCalled();
        const provisional = (patientRepository.persist as jest.Mock).mock.calls[0][0] as Patient;
        expect(provisional.getIsConfirmed()).toBe(false);
        expect(provisional.getDisplayRank()).toBe(4);
        expect(provisional.getBiocodeWeight()).toBe(30);
        expect(encounterRepository.attachPatient).toHaveBeenCalledWith(encounter, provisional.getUuid(), 'patient-1');
    });
});

describe('PatientMatcher grey zone and new voice', () => {
    it('proposes the closest candidate below the auto threshold when it clears the candidate margin', async () => {
        const encounter = makeEncounter();
        const best = makeCandidate('patient-best', 0.8);
        const patientRepository = makePatientRepository({ hasConfirmed: true, candidates: [best] });
        const encounterRepository = makeEncounterRepository();
        const matcher = new PatientMatcher(patientRepository, encounterRepository, makeLogger());

        await attach(matcher, encounter);

        const provisional = (patientRepository.persist as jest.Mock).mock.calls[0][0] as Patient;
        expect(provisional.getIsConfirmed()).toBe(false);
        expect(encounterRepository.attachPatient).toHaveBeenCalledWith(
            encounter,
            provisional.getUuid(),
            'patient-best',
        );
    });

    it('creates a provisional patient without candidate when two candidates are too close', async () => {
        const encounter = makeEncounter();
        const best = makeCandidate('patient-1', 0.6);
        const second = makeCandidate('patient-2', 0.58);
        const patientRepository = makePatientRepository({ hasConfirmed: true, candidates: [best, second] });
        const encounterRepository = makeEncounterRepository();
        const matcher = new PatientMatcher(patientRepository, encounterRepository, makeLogger());

        await attach(matcher, encounter);

        const provisional = (patientRepository.persist as jest.Mock).mock.calls[0][0] as Patient;
        expect(provisional.getIsConfirmed()).toBe(false);
        expect(encounterRepository.attachPatient).toHaveBeenCalledWith(encounter, provisional.getUuid(), null);
    });

    it('creates a provisional patient without candidate when no confirmed patient clears the floor', async () => {
        const encounter = makeEncounter();
        const patientRepository = makePatientRepository({ hasConfirmed: true, candidates: [] });
        const encounterRepository = makeEncounterRepository();
        const matcher = new PatientMatcher(patientRepository, encounterRepository, makeLogger());

        await attach(matcher, encounter);

        const provisional = (patientRepository.persist as jest.Mock).mock.calls[0][0] as Patient;
        expect(provisional.getIsConfirmed()).toBe(false);
        expect(patientRepository.mergeConfirmedBiocode).not.toHaveBeenCalled();
        expect(encounterRepository.attachPatient).toHaveBeenCalledWith(encounter, provisional.getUuid(), null);
    });

    it('keeps the grey zone candidate when the best candidate sits exactly on the floor', async () => {
        const encounter = makeEncounter();
        const best = makeCandidate('patient-floor', 0.55);
        const patientRepository = makePatientRepository({ hasConfirmed: true, candidates: [best] });
        const encounterRepository = makeEncounterRepository();
        const matcher = new PatientMatcher(patientRepository, encounterRepository, makeLogger());

        await attach(matcher, encounter);

        const provisional = (patientRepository.persist as jest.Mock).mock.calls[0][0] as Patient;
        expect(encounterRepository.attachPatient).toHaveBeenCalledWith(
            encounter,
            provisional.getUuid(),
            'patient-floor',
        );
    });
});

describe('PatientMatcher below-floor candidate', () => {
    it('creates a provisional patient without candidate when a candidate sits below the floor', async () => {
        const encounter = makeEncounter();
        const tooFar = makeCandidate('patient-too-far', 0.4);
        const patientRepository = makePatientRepository({ hasConfirmed: true, candidates: [tooFar] });
        const encounterRepository = makeEncounterRepository();
        const matcher = new PatientMatcher(patientRepository, encounterRepository, makeLogger());

        await attach(matcher, encounter);

        const provisional = (patientRepository.persist as jest.Mock).mock.calls[0][0] as Patient;
        expect(provisional.getIsConfirmed()).toBe(false);
        expect(encounterRepository.attachPatient).toHaveBeenCalledWith(encounter, provisional.getUuid(), null);
    });
});
