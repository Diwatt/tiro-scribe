import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Patient } from '@/Entity/Patient';
import { createTestOrm } from '../helpers/mikroOrm';

dayjs.extend(utc);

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
