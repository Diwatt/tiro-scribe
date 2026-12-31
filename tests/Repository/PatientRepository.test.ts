import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Patient } from '@/Entity/Patient';
import { PatientNotFoundException } from '@/Exception';
import { Biocode, SpeakerModelContract } from '@/InferenceModel/SpeakerRecognition';
import { createTestOrm } from '../helpers/mikroOrm';

dayjs.extend(utc);

const makePatient = (
    uuid: string,
    biocode: number[],
    biocodeModelVersion: string = SpeakerModelContract.MODEL_VERSION,
): Patient => new Patient({ uuid, biocode, biocodeModelVersion });

describe('PatientRepository findClosestByBiocode', () => {
    test('returns the closest patient at or above the threshold', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        await repository.persist(makePatient('patient-near', [1, 0]));
        await repository.persist(makePatient('patient-far', [0, 1]));

        const best = await repository.findClosestByBiocode(new Biocode([1, 0], 1), 0.38);

        expect(best?.patient.getUuid()).toBe('patient-near');
        expect(best?.similarity).toBeCloseTo(1, 5);
        await orm.close(true);
    });

    test('returns null when every stored biocode is farther than the threshold', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        await repository.persist(makePatient('patient-far', [0, 1]));

        expect(await repository.findClosestByBiocode(new Biocode([1, 0], 1), 0.38)).toBeNull();
        await orm.close(true);
    });

    test('skips legacy rows without a measured biocode', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        await repository.persist(makePatient('patient-legacy', []));

        expect(await repository.findClosestByBiocode(new Biocode([1, 0], 1), 0.38)).toBeNull();
        await orm.close(true);
    });

    test('skips legacy biocodes measured at another embedding dimension', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        await repository.persist(makePatient('patient-legacy-128', [1, 0, 0, 0]));

        expect(await repository.findClosestByBiocode(new Biocode([1, 0], 1), 0.38)).toBeNull();
        await orm.close(true);
    });

    test('skips biocodes measured by another speaker model generation at the same dimension', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        await repository.persist(makePatient('patient-campp-500f', [1, 0], 'speaker-campp@1.1.0'));

        expect(await repository.findClosestByBiocode(new Biocode([1, 0], 1), 0.38)).toBeNull();
        await orm.close(true);
    });

    test('never merges a same-channel impostor scoring 0.86 at the calibrated 0.96 threshold', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        const impostorNorm = Math.sqrt(1 - 0.86 * 0.86);
        await repository.persist(makePatient('patient-impostor', [0.86, impostorNorm]));

        expect(await repository.findClosestByBiocode(new Biocode([1, 0], 1), 0.96)).toBeNull();
        await orm.close(true);
    });

    test('still merges the same patient across sessions at the calibrated 0.96 threshold', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        await repository.persist(makePatient('patient-same', [1, 0]));

        const best = await repository.findClosestByBiocode(new Biocode([1, 0], 1), 0.96);

        expect(best?.patient.getUuid()).toBe('patient-same');
        expect(best?.similarity).toBeCloseTo(1, 5);
        await orm.close(true);
    });
});

describe('PatientRepository findAllInCreationOrder', () => {
    test('returns the patients oldest first', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        await repository.persist(new Patient({ uuid: 'patient-new', createdAt: dayjs.utc('2026-03-01T10:00:00Z') }));
        await repository.persist(new Patient({ uuid: 'patient-old', createdAt: dayjs.utc('2026-01-01T10:00:00Z') }));

        const patients = await repository.findAllInCreationOrder();

        expect(patients.map((patient) => patient.getUuid())).toEqual(['patient-old', 'patient-new']);
        await orm.close(true);
    });

    test('returns an empty list without patients', async () => {
        const orm = await createTestOrm([Patient]);

        expect(await orm.em.getRepository(Patient).findAllInCreationOrder()).toEqual([]);
        await orm.close(true);
    });
});

describe('PatientRepository getCreationRank', () => {
    test('returns the 1-based creation rank of a known patient', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        await repository.persist(new Patient({ uuid: 'patient-old', createdAt: dayjs.utc('2026-01-01T10:00:00Z') }));
        await repository.persist(new Patient({ uuid: 'patient-new', createdAt: dayjs.utc('2026-02-01T10:00:00Z') }));

        expect(await repository.getCreationRank('patient-new')).toBe(2);
        await orm.close(true);
    });

    test('returns null for an unknown patient', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        await repository.persist(new Patient({ uuid: 'patient-only', createdAt: dayjs.utc('2026-01-01T10:00:00Z') }));

        expect(await repository.getCreationRank('patient-missing')).toBeNull();
        await orm.close(true);
    });
});

describe('PatientRepository findCandidatesByBiocode', () => {
    const makeRankedPatient = (uuid: string, biocode: number[], options: { isConfirmed?: boolean; version?: string } = {}) =>
        new Patient({
            uuid,
            biocode,
            biocodeModelVersion: options.version ?? SpeakerModelContract.MODEL_VERSION,
            isConfirmed: options.isConfirmed ?? true,
        });

    test('returns compatible candidates, confirmed or provisional, closest first and limited to two by default', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        await repository.persist(makeRankedPatient('patient-a', [1, 0]));
        await repository.persist(makeRankedPatient('patient-b', [0.8, 0.6]));
        await repository.persist(makeRankedPatient('patient-c', [0.6, 0.8]));

        const candidates = await repository.findCandidatesByBiocode(new Biocode([1, 0], 1), 0.55);

        expect(candidates.map((candidate) => candidate.patient.getUuid())).toEqual(['patient-a', 'patient-b']);
        expect(candidates[0]?.similarity).toBeCloseTo(1, 5);
        expect(candidates[1]?.similarity).toBeCloseTo(0.8, 5);
        await orm.close(true);
    });

    test('drops candidates below the floor', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        await repository.persist(makeRankedPatient('patient-far', [0.6, 0.8]));

        expect(await repository.findCandidatesByBiocode(new Biocode([1, 0], 1), 0.7)).toEqual([]);
        await orm.close(true);
    });

    test('includes provisional patients and skips incompatible models', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        await repository.persist(makeRankedPatient('patient-provisional', [1, 0], { isConfirmed: false }));
        await repository.persist(makeRankedPatient('patient-old-model', [1, 0], { version: 'speaker-campp@1.1.0' }));
        await repository.persist(makeRankedPatient('patient-confirmed', [0.9, 0.1]));

        const candidates = await repository.findCandidatesByBiocode(new Biocode([1, 0], 1), 0.55);

        expect(candidates.map((candidate) => candidate.patient.getUuid())).toEqual([
            'patient-provisional',
            'patient-confirmed',
        ]);
        await orm.close(true);
    });

    test('findConfirmedCandidatesByBiocode keeps only confirmed compatible patients', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        await repository.persist(makeRankedPatient('patient-provisional', [1, 0], { isConfirmed: false }));
        await repository.persist(makeRankedPatient('patient-confirmed', [0.9, 0.1]));

        const candidates = await repository.findConfirmedCandidatesByBiocode(new Biocode([1, 0], 1), 0.55);

        expect(candidates.map((candidate) => candidate.patient.getUuid())).toEqual(['patient-confirmed']);
        await orm.close(true);
    });

    test('hasConfirmedCompatiblePatient ignores provisional and incompatible rows', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        await repository.persist(makeRankedPatient('patient-provisional', [1, 0], { isConfirmed: false }));
        await repository.persist(makeRankedPatient('patient-old-model', [1, 0], { version: 'speaker-campp@1.1.0' }));

        expect(await repository.hasConfirmedCompatiblePatient(new Biocode([1, 0], 1))).toBe(false);
        await repository.persist(makeRankedPatient('patient-confirmed', [0.9, 0.1]));
        expect(await repository.hasConfirmedCompatiblePatient(new Biocode([1, 0], 1))).toBe(true);
        await orm.close(true);
    });
});

describe('PatientRepository mergeBiocode', () => {
    test('folds the session vector with its weight, renormalized', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        const patient = new Patient({
            uuid: 'patient-merged',
            biocode: [1, 0],
            biocodeModelVersion: SpeakerModelContract.MODEL_VERSION,
            biocodeWeight: 1,
        });
        await repository.persist(patient);

        await repository.mergeBiocode(patient, new Biocode([0, 1], 1), 1);

        const stored = await repository.findOne({ uuid: 'patient-merged' });
        expect(stored?.getBiocode()[0]).toBeCloseTo(Math.SQRT1_2, 5);
        expect(stored?.getBiocode()[1]).toBeCloseTo(Math.SQRT1_2, 5);
        expect(stored?.getBiocodeWeight()).toBe(2);
        await orm.close(true);
    });

    test('weights the session by the given duration weight', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        const patient = new Patient({
            uuid: 'patient-weighted',
            biocode: [1, 0],
            biocodeModelVersion: SpeakerModelContract.MODEL_VERSION,
            biocodeWeight: 1,
        });
        await repository.persist(patient);

        await repository.mergeBiocode(patient, new Biocode([0, 1], 1), 3);

        const stored = await repository.findOne({ uuid: 'patient-weighted' });
        expect(stored?.getBiocode()[0]).toBeCloseTo(0.316228, 5);
        expect(stored?.getBiocode()[1]).toBeCloseTo(0.948683, 5);
        expect(stored?.getBiocodeWeight()).toBe(4);
        await orm.close(true);
    });

    test('folds into a provisional patient too', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        const patient = new Patient({
            uuid: 'patient-provisional',
            biocode: [1, 0],
            biocodeModelVersion: SpeakerModelContract.MODEL_VERSION,
            biocodeWeight: 2,
            isConfirmed: false,
        });
        await repository.persist(patient);

        await repository.mergeBiocode(patient, new Biocode([0, 1], 1), 5);

        const stored = await repository.findOne({ uuid: 'patient-provisional' });
        expect(stored?.getBiocode()[0]).toBeCloseTo(0.371391, 5);
        expect(stored?.getBiocode()[1]).toBeCloseTo(0.928477, 5);
        expect(stored?.getBiocodeWeight()).toBe(7);
        expect(stored?.getIsConfirmed()).toBe(false);
        await orm.close(true);
    });

    test('never merges another-model generation', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        const patient = new Patient({
            uuid: 'patient-legacy',
            biocode: [1, 0],
            biocodeModelVersion: 'speaker-campp@1.1.0',
            biocodeWeight: 1,
        });
        await repository.persist(patient);

        await repository.mergeBiocode(patient, new Biocode([0, 1], 1), 5);

        const stored = await repository.findOne({ uuid: 'patient-legacy' });
        expect(stored?.getBiocode()).toEqual([1, 0]);
        expect(stored?.getBiocodeWeight()).toBe(1);
        await orm.close(true);
    });
});

describe('PatientRepository display ranks', () => {
    test('keeps persisted display ranks stable when a patient is deleted', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        const first = new Patient({ uuid: 'patient-first', createdAt: dayjs.utc('2026-01-01T10:00:00Z'), displayRank: 1 });
        const second = new Patient({ uuid: 'patient-second', createdAt: dayjs.utc('2026-02-01T10:00:00Z'), displayRank: 2 });
        const third = new Patient({ uuid: 'patient-third', createdAt: dayjs.utc('2026-03-01T10:00:00Z'), displayRank: 3 });
        await repository.persist(first);
        await repository.persist(second);
        await repository.persist(third);

        await repository.delete(second);

        expect(await repository.getCreationRank('patient-first')).toBe(1);
        expect(await repository.getCreationRank('patient-third')).toBe(3);
        expect(await repository.getNextDisplayRank()).toBe(4);
        await orm.close(true);
    });

    test('falls back to creation order for legacy rows without a display rank', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        await repository.persist(
            new Patient({ uuid: 'patient-legacy-old', createdAt: dayjs.utc('2026-01-01T10:00:00Z'), displayRank: 0 }),
        );
        await repository.persist(
            new Patient({ uuid: 'patient-legacy-new', createdAt: dayjs.utc('2026-02-01T10:00:00Z'), displayRank: 0 }),
        );

        expect(await repository.getCreationRank('patient-legacy-old')).toBe(1);
        expect(await repository.getCreationRank('patient-legacy-new')).toBe(2);
        expect(await repository.getNextDisplayRank()).toBe(3);
        await orm.close(true);
    });

    test('allocates the next rank above every effective rank', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        await repository.persist(
            new Patient({ uuid: 'patient-legacy', createdAt: dayjs.utc('2026-01-01T10:00:00Z'), displayRank: 0 }),
        );
        await repository.persist(
            new Patient({ uuid: 'patient-new', createdAt: dayjs.utc('2026-02-01T10:00:00Z'), displayRank: 5 }),
        );

        expect(await repository.getNextDisplayRank()).toBe(6);
        await orm.close(true);
    });
});

describe('PatientRepository setMemorableLabel', () => {
    test('persists the trimmed label and keeps the display rank', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        const previousUpdate = dayjs.utc('2026-01-01T00:00:00Z');
        await repository.persist(
            new Patient({ uuid: 'patient-label', displayRank: 2, updatedAt: previousUpdate }),
        );

        await repository.setMemorableLabel('patient-label', '  The Wolf Man  ');

        const stored = await repository.findOne({ uuid: 'patient-label' });
        expect(stored?.getMemorableLabel()).toBe('The Wolf Man');
        expect(stored?.getDisplayRank()).toBe(2);
        expect(stored?.getUpdatedAt().isAfter(previousUpdate)).toBe(true);
        await orm.close(true);
    });

    test('clears the label when given null', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        await repository.persist(new Patient({ uuid: 'patient-label', memorableLabel: 'The Wolf Man' }));

        await repository.setMemorableLabel('patient-label', null);

        const stored = await repository.findOne({ uuid: 'patient-label' });
        expect(stored?.getMemorableLabel()).toBeNull();
        await orm.close(true);
    });

    test('raises when the patient does not exist', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);

        await expect(repository.setMemorableLabel('patient-missing', 'The Wolf Man')).rejects.toBeInstanceOf(
            PatientNotFoundException,
        );
        await orm.close(true);
    });
});

describe('PatientRepository candidate limits and rank collisions', () => {
    test('returns an empty list for a non-positive limit', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        await repository.persist(makePatient('patient-a', [1, 0]));

        expect(await repository.findCandidatesByBiocode(new Biocode([1, 0], 1), 0.55, 0)).toEqual([]);
        await orm.close(true);
    });

    test('skips an explicit rank when assigning a fallback rank to a legacy row', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        await repository.persist(
            new Patient({ uuid: 'patient-legacy', createdAt: dayjs.utc('2026-01-01T10:00:00Z'), displayRank: 0 }),
        );
        await repository.persist(
            new Patient({ uuid: 'patient-explicit', createdAt: dayjs.utc('2026-02-01T10:00:00Z'), displayRank: 1 }),
        );

        expect(await repository.getCreationRank('patient-legacy')).toBe(2);
        expect(await repository.getCreationRank('patient-explicit')).toBe(1);
        await orm.close(true);
    });
});
