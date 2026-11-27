import { Encounter } from '@/Entity/Encounter';
import { Patient } from '@/Entity/Patient';
import { ProsodyMetrics } from '@/Entity/ProsodyMetrics';
import { Therapist } from '@/Entity/Therapist';
import { Transcription } from '@/Entity/Transcription';
import { createTestOrm } from '../helpers/mikroOrm';

describe('FK delete rules', () => {
    test('deleting an Encounter cascades to Transcription and ProsodyMetrics and leaves its patient alive', async () => {
        const orm = await createTestOrm([Therapist, Encounter, Patient, Transcription, ProsodyMetrics]);
        const em = orm.em;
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
        // vider l'identity map : findOne par PK sert le cache sinon
        em.clear();

        expect(await em.findOne(Patient, patient.uuid)).not.toBeNull();
        expect(await em.findOne(Transcription, transcription.uuid)).toBeNull();
        expect(await em.findOne(ProsodyMetrics, prosody.uuid)).toBeNull();
        await orm.close(true);
    });

    test('deleting a Patient detaches its encounters instead of deleting them', async () => {
        const orm = await createTestOrm([Therapist, Encounter, Patient]);
        const em = orm.em;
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
        await orm.close(true);
    });

    test('deleting a Therapist is restricted while an encounter references it', async () => {
        const orm = await createTestOrm([Therapist, Encounter]);
        const em = orm.em;
        const therapist = new Therapist();
        await em.upsert(therapist);
        await em.upsert(new Encounter({ therapistId: therapist.uuid }));

        await expect(em.nativeDelete(Therapist, therapist.uuid)).rejects.toThrow();
        await orm.close(true);
    });
});
