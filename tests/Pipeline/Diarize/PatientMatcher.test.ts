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
import { VectorMath } from '@/Math';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { PatientRepository } from '@/Repository/PatientRepository';
import { PatientCandidate } from '@/Repository/Value/PatientCandidate';
import { PatientMatcher } from '@/Pipeline/Diarize/PatientMatcher';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const makeEncounter = (patientId: string | null = null, uuid = 'encounter-1'): Encounter =>
    new Encounter({ therapistId: 'therapist-1', uuid, encryptedAudioPaths: [`recordings/${uuid}.dat`], patientId });

const makePatient = (uuid: string): Patient =>
    new Patient({ uuid, biocode: [0.9, 0.1], biocodeModelVersion: SpeakerModelContract.MODEL_VERSION });

const makeCandidate = (uuid: string, similarity: number): PatientCandidate =>
    new PatientCandidate(makePatient(uuid), similarity);

const makePatientRepository = (options: {
    hasConfirmed?: boolean;
    candidates?: PatientCandidate[];
    confirmedCandidates?: PatientCandidate[];
    nextDisplayRank?: number;
} = {}): PatientRepository =>
    ({
        findCandidatesByBiocode: jest.fn().mockResolvedValue(options.candidates ?? []),
        findConfirmedCandidatesByBiocode: jest
            .fn()
            .mockResolvedValue(options.confirmedCandidates ?? options.candidates ?? []),
        getNextDisplayRank: jest.fn().mockResolvedValue(options.nextDisplayRank ?? 1),
        hasConfirmedCompatiblePatient: jest.fn().mockResolvedValue(options.hasConfirmed ?? false),
        mergeBiocode: jest.fn(async (): Promise<void> => {}),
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
        expect(patientRepository.mergeBiocode).not.toHaveBeenCalled();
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
        expect(patientRepository.mergeBiocode).toHaveBeenCalledWith(best.patient, biocode, 180);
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

        expect(patientRepository.mergeBiocode).not.toHaveBeenCalled();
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
        expect(patientRepository.mergeBiocode).not.toHaveBeenCalled();
        expect(encounterRepository.attachPatient).toHaveBeenCalledWith(encounter, provisional.getUuid(), null);
    });

    it('never suggests a provisional candidate in the grey zone', async () => {
        const encounter = makeEncounter();
        const provisionalCandidate = makeCandidate('patient-provisional', 0.7);
        provisionalCandidate.patient.setIsConfirmed(false);
        const patientRepository = makePatientRepository({
            hasConfirmed: true,
            candidates: [provisionalCandidate],
            confirmedCandidates: [],
        });
        const encounterRepository = makeEncounterRepository();
        const matcher = new PatientMatcher(patientRepository, encounterRepository, makeLogger());

        await attach(matcher, encounter);

        const provisional = (patientRepository.persist as jest.Mock).mock.calls[0][0] as Patient;
        expect(encounterRepository.attachPatient).toHaveBeenCalledWith(encounter, provisional.getUuid(), null);
        expect(patientRepository.mergeBiocode).not.toHaveBeenCalled();
    });

    it('suggests the closest confirmed candidate even when a provisional ranks first', async () => {
        const encounter = makeEncounter();
        const provisionalCandidate = makeCandidate('patient-provisional', 0.7);
        provisionalCandidate.patient.setIsConfirmed(false);
        const confirmedCandidate = makeCandidate('patient-confirmed', 0.6);
        const patientRepository = makePatientRepository({
            hasConfirmed: true,
            candidates: [provisionalCandidate, confirmedCandidate],
            confirmedCandidates: [confirmedCandidate],
            nextDisplayRank: 3,
        });
        const encounterRepository = makeEncounterRepository();
        const matcher = new PatientMatcher(patientRepository, encounterRepository, makeLogger());

        await attach(matcher, encounter);

        const provisional = (patientRepository.persist as jest.Mock).mock.calls[0][0] as Patient;
        expect(encounterRepository.attachPatient).toHaveBeenCalledWith(
            encounter,
            provisional.getUuid(),
            'patient-confirmed',
        );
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

describe('PatientMatcher provisional multi-session grouping', () => {
    const makeInMemoryRepository = (initial: readonly Patient[]) => {
        const patients = [...initial];
        const candidatesOf = (
            pool: readonly Patient[],
            biocode: Biocode,
            floor: number,
            limit: number,
        ): PatientCandidate[] =>
            pool
                .filter(
                    (patient) =>
                        patient.getBiocode().length > 0 &&
                        patient.getBiocodeModelVersion() === SpeakerModelContract.MODEL_VERSION,
                )
                .map(
                    (patient) =>
                        new PatientCandidate(
                            patient,
                            VectorMath.getCosine(biocode.getVector(), patient.getBiocode()),
                        ),
                )
                .filter((candidate) => candidate.similarity >= floor)
                .sort((first, second) => second.similarity - first.similarity)
                .slice(0, limit);
        const repository = {
            findCandidatesByBiocode: jest.fn(async (biocode: Biocode, floor: number, limit = 2) =>
                candidatesOf(patients, biocode, floor, limit),
            ),
            findConfirmedCandidatesByBiocode: jest.fn(async (biocode: Biocode, floor: number, limit = 2) =>
                candidatesOf(
                    patients.filter((patient) => patient.getIsConfirmed()),
                    biocode,
                    floor,
                    limit,
                ),
            ),
            getNextDisplayRank: jest.fn(async () => patients.length + 1),
            hasConfirmedCompatiblePatient: jest.fn(async () =>
                patients.some((patient) => patient.getIsConfirmed()),
            ),
            mergeBiocode: jest.fn(async (patient: Patient, biocode: Biocode, weight: number) => {
                patient.mergeBiocode(biocode.getVector(), weight);
            }),
            persist: jest.fn(async (patient: Patient) => {
                patients.push(patient);

                return patient;
            }),
        } as unknown as PatientRepository;

        return { repository, patients };
    };

    const makeInMemoryEncounters = (): EncounterRepository =>
        ({
            attachPatient: jest.fn(
                async (encounter: Encounter, patientUuid: string, suggestedPatientId: string | null) => {
                    encounter.setPatientId(patientUuid);
                    encounter.setSuggestedPatientId(suggestedPatientId);
                },
            ),
        }) as unknown as EncounterRepository;

    it('groups three sessions of one unconfirmed voice on one provisional subject and sums their weights', async () => {
        const first = new Patient({
            uuid: 'patient-first',
            biocode: [0, 1],
            biocodeModelVersion: SpeakerModelContract.MODEL_VERSION,
            biocodeWeight: 1,
            isConfirmed: true,
        });
        const { repository, patients } = makeInMemoryRepository([first]);
        const encounterRepository = makeInMemoryEncounters();
        const matcher = new PatientMatcher(repository, encounterRepository, makeLogger());
        const encounters = [
            makeEncounter(null, 'enc-1'),
            makeEncounter(null, 'enc-2'),
            makeEncounter(null, 'enc-3'),
        ];
        const weights = [60_000, 45_000, 30_000];
        const biocodes = [
            new Biocode([0.9, 0.1], 1),
            new Biocode([0.89, 0.11], 1),
            new Biocode([0.91, 0.09], 1),
        ];
        for (let index = 0; index < encounters.length; index += 1) {
            await matcher.attachMatchingPatient(
                encounters[index] as Encounter,
                biocodes[index] as Biocode,
                weights[index],
            );
        }
        const provisionals = patients.filter((patient) => !patient.getIsConfirmed());

        expect(provisionals).toHaveLength(1);
        const provisional = provisionals[0] as Patient;
        expect(encounters.map((encounter) => encounter.getPatientId())).toEqual([
            provisional.getUuid(),
            provisional.getUuid(),
            provisional.getUuid(),
        ]);
        expect(provisional.getBiocodeWeight()).toBeCloseTo(135, 5);
        expect(repository.mergeBiocode).toHaveBeenCalledTimes(2);
        expect(repository.persist).toHaveBeenCalledTimes(1);
    });
});
