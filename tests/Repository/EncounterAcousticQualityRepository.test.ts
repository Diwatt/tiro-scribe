/**
 * EncounterAcousticQualityRepository tests: one row per encounter, a replay
 * updates the row in place instead of stacking a second one, an unknown
 * encounter reads null and deleting the encounter takes its row with it.
 */

import type { MikroORM } from '@mikro-orm/sql';
import { ENTITY_CLASSES } from '@/Entity';
import { Encounter } from '@/Entity/Encounter';
import { EncounterAcousticQuality } from '@/Entity/EncounterAcousticQuality';
import { Therapist } from '@/Entity/Therapist';
import type { EncounterAcousticQualityRepository } from '@/Repository/EncounterAcousticQualityRepository';
import { createTestOrm } from '../helpers/mikroOrm';

const qualityOf = (encounterId: string, overrides: Partial<EncounterAcousticQuality> = {}): EncounterAcousticQuality =>
    new EncounterAcousticQuality({
        encounterId,
        signalToNoiseDb: 21,
        speechLevelDbfs: -19,
        noiseFloorDbfs: -40,
        voiceActivityIntervals: [[0, 1_000], [2_000, 3_000]],
        deviceModel: 'Pixel 10a',
        dspVersion: 'prosody-dsp@2.0.0',
        ...overrides,
    });

describe('EncounterAcousticQualityRepository', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounterId: string;
    let repository: EncounterAcousticQualityRepository;

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        const therapist = new Therapist({});
        await orm.em.persist(therapist);
        const encounter = new Encounter({ encryptedAudioPaths: ['/audio/session.dat'], therapistId: therapist.uuid });
        await orm.em.persist(encounter);
        await orm.em.flush();
        encounterId = encounter.getUuid();
        repository = orm.em.getRepository(EncounterAcousticQuality) as unknown as EncounterAcousticQualityRepository;
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('persists the session quality and its device identity', async () => {
        await repository.save(qualityOf(encounterId));

        const stored = await repository.findByEncounter(encounterId);
        expect(stored?.getSignalToNoiseDb()).toBeCloseTo(21, 6);
        expect(stored?.getSpeechLevelDbfs()).toBeCloseTo(-19, 6);
        expect(stored?.getNoiseFloorDbfs()).toBeCloseTo(-40, 6);
        expect(stored?.getVoiceActivityIntervals()).toEqual([[0, 1_000], [2_000, 3_000]]);
        expect(stored?.getDeviceModel()).toBe('Pixel 10a');
        expect(stored?.getDspVersion()).toBe('prosody-dsp@2.0.0');
    });

    it('updates the row in place on a replay instead of stacking a second one', async () => {
        await repository.save(qualityOf(encounterId));
        const first = await repository.findByEncounter(encounterId);
        await repository.save(qualityOf(encounterId, { signalToNoiseDb: 28, voiceActivityIntervals: [[0, 2_000]], deviceModel: 'iPad14,5' }));

        const stored = await repository.findByEncounter(encounterId);
        expect(stored?.getUuid()).toBe(first?.getUuid());
        expect(stored?.getSignalToNoiseDb()).toBeCloseTo(28, 6);
        expect(stored?.getVoiceActivityIntervals()).toEqual([[0, 2_000]]);
        expect(stored?.getDeviceModel()).toBe('iPad14,5');
    });

    it('finds no row for an encounter never measured', async () => {
        expect(await repository.findByEncounter(encounterId)).toBeNull();
    });

    it('deletes the row of the encounter', async () => {
        await repository.save(qualityOf(encounterId));

        await repository.deleteByEncounter(encounterId);

        expect(await repository.findByEncounter(encounterId)).toBeNull();
    });

    it('takes the row with a deleted encounter', async () => {
        await repository.save(qualityOf(encounterId));

        await orm.em.nativeDelete(Encounter, { uuid: encounterId });

        expect(await repository.findByEncounter(encounterId)).toBeNull();
    });
});
