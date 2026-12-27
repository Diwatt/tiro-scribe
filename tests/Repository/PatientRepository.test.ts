import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Patient } from '@/Entity/Patient';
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

describe('PatientRepository getCreationRankOf', () => {
    test('returns the 1-based creation rank of a known patient', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        await repository.persist(new Patient({ uuid: 'patient-old', createdAt: dayjs.utc('2026-01-01T10:00:00Z') }));
        await repository.persist(new Patient({ uuid: 'patient-new', createdAt: dayjs.utc('2026-02-01T10:00:00Z') }));

        expect(await repository.getCreationRankOf('patient-new')).toBe(2);
        await orm.close(true);
    });

    test('returns null for an unknown patient', async () => {
        const orm = await createTestOrm([Patient]);
        const repository = orm.em.getRepository(Patient);
        await repository.persist(new Patient({ uuid: 'patient-only', createdAt: dayjs.utc('2026-01-01T10:00:00Z') }));

        expect(await repository.getCreationRankOf('patient-missing')).toBeNull();
        await orm.close(true);
    });
});
