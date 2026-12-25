/**
 * EncounterVadTrackRepository tests: one row per encounter, a replay replaces
 * it in place, the track is only handed back for its own VAD model version,
 * the row follows a deleted encounter and a mismatched frame count fails.
 */

import type { MikroORM } from '@mikro-orm/sql';
import { ENTITY_CLASSES } from '@/Entity';
import { Encounter } from '@/Entity/Encounter';
import { EncounterVadTrack } from '@/Entity/EncounterVadTrack';
import { Therapist } from '@/Entity/Therapist';
import { PipelineException } from '@/Exception';
import type { EncounterVadTrackRepository } from '@/Repository/EncounterVadTrackRepository';
import { VadProbabilityTrack } from '@/Pipeline/Cut/Value/VadProbabilityTrack';
import { createTestOrm } from '../helpers/mikroOrm';

const MODEL_VERSION = 'silero-vad@6.3';

describe('EncounterVadTrackRepository', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounterId: string;
    let repository: EncounterVadTrackRepository;

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        const therapist = new Therapist({});
        await orm.em.persist(therapist);
        const encounter = new Encounter({ encryptedAudioPaths: ['/audio/session.dat'], therapistId: therapist.uuid });
        await orm.em.persist(encounter);
        await orm.em.flush();
        encounterId = encounter.getUuid();
        repository = orm.em.getRepository(EncounterVadTrack) as unknown as EncounterVadTrackRepository;
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('persists the speech probability track and reads the same floats back', async () => {
        const track = new VadProbabilityTrack(Float32Array.from([0.1, 0.9, 0.35, 0.5]));

        await repository.save(encounterId, MODEL_VERSION, track);

        const stored = await repository.findTrack(encounterId, MODEL_VERSION);
        expect(stored?.getNbFrames()).toBe(4);
        expect(Array.from(stored?.probabilities ?? [])).toEqual(Array.from(track.probabilities));
    });

    it('replaces the row in place on a replay instead of stacking a second row', async () => {
        await repository.save(encounterId, MODEL_VERSION, new VadProbabilityTrack(Float32Array.from([0.1, 0.2])));
        const first = await repository.findByEncounter(encounterId);
        await repository.save(
            encounterId,
            MODEL_VERSION,
            new VadProbabilityTrack(Float32Array.from([0.8, 0.9, 0.95])),
        );

        const rows = await orm.em.find(EncounterVadTrack, { encounterId });
        const stored = await repository.findTrack(encounterId, MODEL_VERSION);
        expect(rows).toHaveLength(1);
        expect(rows[0].getUuid()).toBe(first?.getUuid());
        expect(stored?.getNbFrames()).toBe(3);
    });

    it('returns null on a legacy encounter with no track', async () => {
        expect(await repository.findTrack(encounterId, MODEL_VERSION)).toBeNull();
    });

    it('returns null without altering the stored track when it was produced by an older VAD version', async () => {
        await repository.save(encounterId, 'silero-vad@5', new VadProbabilityTrack(Float32Array.from([0.5])));

        expect(await repository.findTrack(encounterId, MODEL_VERSION)).toBeNull();
        const stored = await repository.findByEncounter(encounterId);
        expect(stored?.getModelVersion()).toBe('silero-vad@5');
        expect(stored?.getNbFrames()).toBe(1);
    });

    it('rejects a stored row whose declared frame count disagrees with its payload', async () => {
        await orm.em.persist(
            new EncounterVadTrack({
                encounterId,
                modelVersion: MODEL_VERSION,
                nbFrames: 5,
                probabilitiesBase64: new VadProbabilityTrack(Float32Array.from([0.5])).toBase64(),
            }),
        );
        await orm.em.flush();

        await expect(repository.findTrack(encounterId, MODEL_VERSION)).rejects.toThrow(PipelineException);
    });

    it('deletes the track of the encounter', async () => {
        await repository.save(encounterId, MODEL_VERSION, new VadProbabilityTrack(Float32Array.from([0.5])));

        await repository.deleteByEncounter(encounterId);

        expect(await repository.findByEncounter(encounterId)).toBeNull();
    });

    it('takes the track with a deleted encounter', async () => {
        await repository.save(encounterId, MODEL_VERSION, new VadProbabilityTrack(Float32Array.from([0.5])));

        await orm.em.nativeDelete(Encounter, { uuid: encounterId });

        expect(await repository.findByEncounter(encounterId)).toBeNull();
    });
});
