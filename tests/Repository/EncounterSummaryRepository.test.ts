/**
 * EncounterSummary repository tests: the summary is one row per encounter, the
 * map blocks accumulate and replace by index, the merge lands the summary text
 * in the completion write, and a deleted encounter takes its summary with it.
 */

import type { MikroORM } from '@mikro-orm/sql';
import { ENTITY_CLASSES } from '@/Entity';
import { Encounter } from '@/Entity/Encounter';
import { SummaryBlock } from '@/Entity/Value/SummaryBlock';
import { Therapist } from '@/Entity/Therapist';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import { createTestOrm } from '../helpers/mikroOrm';

describe('EncounterRepository encounter summary', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let repository: EncounterRepository;

    const blockOf = (index: number, text: string): SummaryBlock =>
        new SummaryBlock(index, index * 1_000, index * 1_000 + 1_000, text);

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
        await repository.persistSummaryBlock(encounter.getUuid(), blockOf(0, 'Le patient dort mal.'), 'gemma-4-e2b', '8da4w', '5');

        const summary = await repository.findEncounterSummary(encounter.getUuid());
        expect(summary?.getBlocks()).toHaveLength(1);
        expect(summary?.getBlocks()[0].text).toBe('Le patient dort mal.');
        expect(summary?.getModelName()).toBe('gemma-4-e2b');
        expect(summary?.getModelVersion()).toBe('8da4w');
        expect(summary?.getPromptVersion()).toBe('5');
        expect(summary?.getCursor()).toBe(1);
        expect(summary?.isSummarized()).toBe(false);
    });

    it('appends the blocks in reading order', async () => {
        await repository.persistSummaryBlock(encounter.getUuid(), blockOf(1, 'second'), 'm', 'v', '5');
        await repository.persistSummaryBlock(encounter.getUuid(), blockOf(0, 'premier'), 'm', 'v', '5');

        const summary = await repository.findEncounterSummary(encounter.getUuid());
        expect(summary?.getBlocks().map((block) => block.index)).toEqual([0, 1]);
        expect(summary?.getCursor()).toBe(2);
    });

    it('replaces the block of the same index on a replay', async () => {
        await repository.persistSummaryBlock(encounter.getUuid(), blockOf(0, 'avant'), 'm', 'v', '5');
        await repository.persistSummaryBlock(encounter.getUuid(), blockOf(0, 'après'), 'm', 'v', '5');

        const summary = await repository.findEncounterSummary(encounter.getUuid());
        expect(summary?.getBlocks()).toHaveLength(1);
        expect(summary?.getBlocks()[0].text).toBe('après');
    });

    it('completes the summary with the merged text', async () => {
        await repository.persistSummaryBlock(encounter.getUuid(), blockOf(0, 'Le patient dort mal.'), 'm', 'v', '5');

        await repository.completeEncounterSummary(encounter.getUuid(), 'Le patient dort mal et craint l\'abandon.');

        const summary = await repository.findEncounterSummary(encounter.getUuid());
        expect(summary?.isSummarized()).toBe(true);
        expect(summary?.getText()).toBe('Le patient dort mal et craint l\'abandon.');
        expect(summary?.getCursor()).toBe(2);
    });

    it('refuses to complete a summary that was never started', async () => {
        await expect(repository.completeEncounterSummary(encounter.getUuid(), '')).rejects.toThrow();
    });

    it('persists the subject-name proposals on the completed summary', async () => {
        await repository.persistSummaryBlock(encounter.getUuid(), blockOf(0, 'Le patient dort mal.'), 'm', 'v', '5');
        await repository.completeEncounterSummary(encounter.getUuid(), 'Le patient dort mal.');

        await repository.persistSummaryPseudonymProposals(encounter.getUuid(), ['The open door', 'The long winter', 'The quiet shore']);

        const summary = await repository.findEncounterSummary(encounter.getUuid());
        expect(summary?.getPseudonymProposals()).toEqual(['The open door', 'The long winter', 'The quiet shore']);
    });

    it('refuses to store the subject-name proposals without a summary row', async () => {
        await expect(
            repository.persistSummaryPseudonymProposals(encounter.getUuid(), ['The open door', 'The long winter', 'The quiet shore']),
        ).rejects.toThrow();
    });

    it('deletes the summary of the encounter', async () => {
        await repository.persistSummaryBlock(encounter.getUuid(), blockOf(0, 'premier'), 'm', 'v', '5');

        await repository.deleteEncounterSummary(encounter.getUuid());

        expect(await repository.findEncounterSummary(encounter.getUuid())).toBeNull();
    });

    it('cascades the summary with the encounter', async () => {
        await repository.persistSummaryBlock(encounter.getUuid(), blockOf(0, 'premier'), 'm', 'v', '5');

        await repository.delete(encounter);

        expect(await repository.findEncounterSummary(encounter.getUuid())).toBeNull();
    });
});
