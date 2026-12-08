import { Encounter } from '@/Entity/Encounter';
import { Patient } from '@/Entity/Patient';
import { ProsodyMetrics } from '@/Entity/ProsodyMetrics';
import { Therapist } from '@/Entity/Therapist';
import { Transcription } from '@/Entity/Transcription';
import { createTestOrm } from '../helpers/mikroOrm';
import type { MikroORM } from '@mikro-orm/core';

/** The three FK delete policies of the schema - ours, not the ORM's: a
 * MikroORM upgrade silently changing a default would corrupt the vault
 * (orphans, or a wipe reaching the therapist row). One shared boot. */
describe('FK delete rules', () => {
    let orm: MikroORM;

    beforeAll(async () => {
        orm = await createTestOrm([Therapist, Encounter, Patient, Transcription, ProsodyMetrics]);
    });

    afterAll(async () => {
        await orm.close(true);
    });

    test('deleting an Encounter cascades to Transcription and ProsodyMetrics and leaves its patient alive', async () => {
        const em = orm.em.fork();
        const therapist = new Therapist();
        await em.upsert(therapist);
        const patient = new Patient();
        await em.upsert(patient);
        const encounter = new Encounter({ therapistId: therapist.uuid, patientId: patient.uuid });
        await em.upsert(encounter);

        const transcription = new Transcription({ encounterId: encounter.uuid });
        const prosody = new ProsodyMetrics({ encounterId: encounter.uuid });
        await em.upsert(transcription);
        await em.upsert(prosody);

        await em.nativeDelete(Encounter, encounter.uuid);
        // clear the identity map: otherwise findOne by primary key serves the cache
        em.clear();

        expect(await em.findOne(Patient, patient.uuid)).not.toBeNull();
        expect(await em.findOne(Transcription, transcription.uuid)).toBeNull();
        expect(await em.findOne(ProsodyMetrics, prosody.uuid)).toBeNull();
    });

    test('deleting a Patient detaches its encounters instead of deleting them', async () => {
        const em = orm.em.fork();
        const therapist = new Therapist();
        await em.upsert(therapist);
        const patient = new Patient();
        await em.upsert(patient);
        const encounter = new Encounter({ therapistId: therapist.uuid, patientId: patient.uuid });
        await em.upsert(encounter);

        await em.nativeDelete(Patient, patient.uuid);
        em.clear();

        const reloaded = await em.findOne(Encounter, encounter.uuid);
        expect(reloaded).not.toBeNull();
        expect(reloaded?.getPatientId()).toBeNull();
    });

    test('deleting a Therapist is restricted while an encounter references it', async () => {
        const em = orm.em.fork();
        const therapist = new Therapist();
        await em.upsert(therapist);
        await em.upsert(new Encounter({ therapistId: therapist.uuid }));

        await expect(em.nativeDelete(Therapist, therapist.uuid)).rejects.toThrow();
    });
});
