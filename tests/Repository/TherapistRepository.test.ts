import { Container } from '@/Core/Container';
import { Therapist } from '@/Entity/Therapist';
import { MasterKeyVault, VaultKeyPresence } from '@/Security/MasterKeyVault';
import { TherapistSessionStatus } from '@/Repository/TherapistRepository';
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
        expect(await orm.em.getRepository(Therapist).findCurrent()).toBeUndefined();
        await orm.close(true);
    });

    test('getSessionStatus is NoTherapist without a therapist', async () => {
        const orm = await createTestOrm([Therapist]);
        expect(await orm.em.getRepository(Therapist).getSessionStatus()).toBe(TherapistSessionStatus.NoTherapist);
        await orm.close(true);
    });

    test('getSessionStatus is Active when the vault holds the key', async () => {
        const fakeVault = { getKeyPresence: jest.fn().mockResolvedValue(VaultKeyPresence.Present), save: jest.fn() };
        Container.register(MasterKeyVault as never, () => fakeVault as never);

        const orm = await createTestOrm([Therapist]);
        const repo = orm.em.getRepository(Therapist);
        await repo.persist(new Therapist());

        expect(await repo.getSessionStatus()).toBe(TherapistSessionStatus.Active);
        expect(fakeVault.getKeyPresence).toHaveBeenCalled();
        await orm.close(true);
    });

    test('getSessionStatus is KeyMissing when the key is gone from an accessible keychain (restore, never onboard)', async () => {
        const fakeVault = { getKeyPresence: jest.fn().mockResolvedValue(VaultKeyPresence.Absent), save: jest.fn() };
        Container.register(MasterKeyVault as never, () => fakeVault as never);

        const orm = await createTestOrm([Therapist]);
        const repo = orm.em.getRepository(Therapist);
        await repo.persist(new Therapist());

        expect(await repo.getSessionStatus()).toBe(TherapistSessionStatus.KeyMissing);
        await orm.close(true);
    });

    test('getSessionStatus is VaultInaccessible when the keychain is unreadable', async () => {
        const fakeVault = {
            getKeyPresence: jest.fn().mockResolvedValue(VaultKeyPresence.VaultInaccessible),
            save: jest.fn(),
        };
        Container.register(MasterKeyVault as never, () => fakeVault as never);

        const orm = await createTestOrm([Therapist]);
        const repo = orm.em.getRepository(Therapist);
        await repo.persist(new Therapist());

        expect(await repo.getSessionStatus()).toBe(TherapistSessionStatus.VaultInaccessible);
        await orm.close(true);
    });
});
