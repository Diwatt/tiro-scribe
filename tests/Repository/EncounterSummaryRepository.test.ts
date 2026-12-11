/**
 * EncounterSummary repository tests: the summary is one row per encounter, the
 * map blocks accumulate and replace by index, the reduce lands themes and facts
 * in the completion write, and a deleted encounter takes its summary with it.
 */

import type { MikroORM } from '@mikro-orm/sql';
import { ENTITY_CLASSES } from '@/Entity';
import { Encounter } from '@/Entity/Encounter';
import { SummaryBlock } from '@/Entity/SummaryBlock';
import { SummaryFact } from '@/Entity/SummaryFact';
import { Therapist } from '@/Entity/Therapist';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import { createTestOrm } from '../helpers/mikroOrm';

const factOf = (text: string, turnId: string): SummaryFact => new SummaryFact(text, turnId, 0, 1_200, 'patient');

describe('EncounterRepository encounter summary', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let repository: EncounterRepository;

    const blockOf = (index: number, themes: readonly string[], facts: readonly SummaryFact[]): SummaryBlock =>
        new SummaryBlock(index, index * 1_000, index * 1_000 + 1_000, themes, facts);

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        const therapist = new Therapist({});
        await orm.em.persist(therapist);
        encounter = new Encounter({ encryptedAudioPaths: ['/audio/session.dat'], therapistId: therapist.uuid });
        await orm.em.persist(encounter);
        await orm.em.flush();

        repository = orm.em.getRepository(Encounter) as unknown as EncounterRepository;
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('finds no summary before the first block', async () => {
        expect(await repository.findEncounterSummary(encounter.getUuid())).toBeNull();
    });

    it('persists a block with the model identity', async () => {
        await repository.persistSummaryBlock(
            encounter.getUuid(),
            blockOf(0, ['sommeil'], [factOf('dort mal', 'turn-2')]),
            'gemma-4-e2b',
            '8da4w',
            '1',
        );

        const summary = await repository.findEncounterSummary(encounter.getUuid());
        expect(summary?.getBlocks()).toHaveLength(1);
        expect(summary?.getBlocks()[0].themes).toEqual(['sommeil']);
        expect(summary?.getBlocks()[0].facts[0].turnId).toBe('turn-2');
        expect(summary?.getModelName()).toBe('gemma-4-e2b');
        expect(summary?.getModelVersion()).toBe('8da4w');
        expect(summary?.getPromptVersion()).toBe('1');
        expect(summary?.getCursor()).toBe(1);
        expect(summary?.isSummarized()).toBe(false);
    });

    it('appends the blocks in reading order', async () => {
        await repository.persistSummaryBlock(encounter.getUuid(), blockOf(1, ['b'], []), 'm', 'v', '1');
        await repository.persistSummaryBlock(encounter.getUuid(), blockOf(0, ['a'], []), 'm', 'v', '1');

        const summary = await repository.findEncounterSummary(encounter.getUuid());
        expect(summary?.getBlocks().map((block) => block.index)).toEqual([0, 1]);
        expect(summary?.getCursor()).toBe(2);
    });

    it('replaces the block of the same index on a replay', async () => {
        await repository.persistSummaryBlock(encounter.getUuid(), blockOf(0, ['avant'], []), 'm', 'v', '1');
        await repository.persistSummaryBlock(encounter.getUuid(), blockOf(0, ['après'], []), 'm', 'v', '1');

        const summary = await repository.findEncounterSummary(encounter.getUuid());
        expect(summary?.getBlocks()).toHaveLength(1);
        expect(summary?.getBlocks()[0].themes).toEqual(['après']);
    });

    it('completes the summary with the reduce output', async () => {
        await repository.persistSummaryBlock(
            encounter.getUuid(),
            blockOf(0, ['sommeil'], [factOf('dort mal', 'turn-2')]),
            'm',
            'v',
            '1',
        );

        await repository.completeEncounterSummary(encounter.getUuid(), ['sommeil', 'famille'], [factOf('dort mal', 'turn-2')]);

        const summary = await repository.findEncounterSummary(encounter.getUuid());
        expect(summary?.isSummarized()).toBe(true);
        expect(summary?.getThemes()).toEqual(['sommeil', 'famille']);
        expect(summary?.getFacts()).toHaveLength(1);
        expect(summary?.getCursor()).toBe(2);
    });

    it('refuses to complete a summary that was never started', async () => {
        await expect(repository.completeEncounterSummary(encounter.getUuid(), [], [])).rejects.toThrow();
    });

    it('deletes the summary of the encounter', async () => {
        await repository.persistSummaryBlock(encounter.getUuid(), blockOf(0, ['a'], []), 'm', 'v', '1');

        await repository.deleteEncounterSummary(encounter.getUuid());

        expect(await repository.findEncounterSummary(encounter.getUuid())).toBeNull();
    });

    it('cascades the summary with the encounter', async () => {
        await repository.persistSummaryBlock(encounter.getUuid(), blockOf(0, ['a'], []), 'm', 'v', '1');

        await repository.delete(encounter);

        expect(await repository.findEncounterSummary(encounter.getUuid())).toBeNull();
    });
});
