/**
 * SpokenPhraseRepository tests: the phrase map is written by range
 * replacement — [fromMs, toMs) is removed and the new phrases inserted in one
 * flush, so a rewritten range never leaves stale lines behind and the phrases
 * outside the range are untouched.
 */

import { ENTITY_CLASSES } from '@/Entity';
import { Encounter } from '@/Entity/Encounter';
import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { Therapist } from '@/Entity/Therapist';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import type { MikroORM } from '@mikro-orm/sql';
import { createTestOrm } from '../helpers/mikroOrm';

describe('SpokenPhraseRepository', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let repository: SpokenPhraseRepository;

    const phraseAt = (startMs: number, endMs: number): SpokenPhrase =>
        SpokenPhrase.create(encounter.getUuid(), startMs, endMs, 'vad-test');

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        const em = orm.em;
        const therapist = new Therapist({});
        await em.persist(therapist);
        encounter = new Encounter({ encryptedAudioPaths: ['/audio/session.dat'], therapistId: therapist.uuid });
        await em.persist(encounter);
        await em.flush();

        repository = em.getRepository(SpokenPhrase) as unknown as SpokenPhraseRepository;
    });

    afterEach(async () => {
        await orm.close(true);
    });

    const bounds = async (): Promise<Array<[number, number]>> => {
        const phrases = await repository.findByEncounter(encounter.getUuid());

        return phrases.map((phrase) => [phrase.getStartMs(), phrase.getEndMs()]);
    };

    it('replaces the phrases starting inside the time slice and keeps the phrases outside it', async () => {
        await repository.persist(phraseAt(0, 1000));
        await repository.persist(phraseAt(1000, 2000));
        await repository.persist(phraseAt(2000, 3000));

        await repository.replacePhrasesStartingBetween(encounter.getUuid(), 1000, 2000, [phraseAt(1000, 2400)]);

        expect(await bounds()).toEqual([
            [0, 1000],
            [1000, 2400],
            [2000, 3000],
        ]);
    });

    it('leaves no stale line when the replacement shifts the bounds', async () => {
        await repository.persist(phraseAt(500, 1500));
        await repository.persist(phraseAt(1500, 2500));

        // the new card covers a shifted range: the old lines are gone, not upserted by startMs
        await repository.replacePhrasesStartingBetween(encounter.getUuid(), 500, 2500, [phraseAt(700, 1400), phraseAt(1400, 2300)]);

        expect(await bounds()).toEqual([
            [700, 1400],
            [1400, 2300],
        ]);
    });

    it('reports the end of the last closed phrase as the vad cursor', async () => {
        await repository.persist(phraseAt(0, 1000));
        await repository.persist(phraseAt(1500, 2600));

        expect(await repository.findLastEndMs(encounter.getUuid())).toBe(2600);
        expect(await repository.findLastEndMs('no-such-encounter')).toBe(0);
    });
});
