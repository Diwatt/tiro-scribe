import { Therapist } from '@/Entity/Therapist';
import { TherapistAccessStatus } from '@/Repository/TherapistRepository';
import { createTestOrm } from '../helpers/mikroOrm';

describe('TherapistRepository', () => {
    test('persist + findCurrent round-trip', async () => {
        const orm = await createTestOrm([Therapist]);
        const repo = orm.em.getRepository(Therapist);

        const therapist = new Therapist({ email: 'v@tiro.dev' });
        await repo.persist(therapist);

        const found = await repo.findCurrent();
        expect(found?.getEmail()).toBe('v@tiro.dev');
        await orm.close(true);
    });

    test('findCurrent returns undefined on an empty table', async () => {
        const orm = await createTestOrm([Therapist]);
        expect(await orm.em.getRepository(Therapist).findCurrent()).toBeNull();
        await orm.close(true);
    });

    test('getAccessStatus is NoTherapist without a therapist', async () => {
        const orm = await createTestOrm([Therapist]);
        expect(await orm.em.getRepository(Therapist).getAccessStatus()).toBe(TherapistAccessStatus.NoTherapist);
        await orm.close(true);
    });

    test('getAccessStatus is Active when a therapist row exists', async () => {
        const orm = await createTestOrm([Therapist]);
        const repo = orm.em.getRepository(Therapist);
        await repo.persist(new Therapist());

        expect(await repo.getAccessStatus()).toBe(TherapistAccessStatus.Active);
        await orm.close(true);
    });
});
