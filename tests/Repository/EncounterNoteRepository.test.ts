/**
 * EncounterNoteRepository tests: one note per encounter, the text replaced in
 * place on every typing session, an emptied note leaving no row behind, and
 * the row following a deleted encounter.
 */

import type { MikroORM } from '@mikro-orm/sql';
import { ENTITY_CLASSES } from '@/Entity';
import { Encounter } from '@/Entity/Encounter';
import { EncounterNote } from '@/Entity/EncounterNote';
import { Therapist } from '@/Entity/Therapist';
import type { EncounterNoteRepository } from '@/Repository/EncounterNoteRepository';
import { createTestOrm } from '../helpers/mikroOrm';

describe('EncounterNoteRepository', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounterId: string;
    let repository: EncounterNoteRepository;

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        const therapist = new Therapist({});
        await orm.em.persist(therapist);
        const encounter = new Encounter({ encryptedAudioPaths: ['/audio/session.dat'], therapistId: therapist.uuid });
        await orm.em.persist(encounter);
        await orm.em.flush();
        encounterId = encounter.getUuid();
        repository = orm.em.getRepository(EncounterNote) as unknown as EncounterNoteRepository;
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('finds no note before the therapist wrote one', async () => {
        expect(await repository.findByEncounter(encounterId)).toBeNull();
    });

    it('persists the note text and reads it back', async () => {
        await repository.saveText(encounterId, 'Lotus seems calmer.');

        const note = await repository.findByEncounter(encounterId);
        expect(note?.getText()).toBe('Lotus seems calmer.');
        expect(note?.getEncounterId()).toBe(encounterId);
    });

    it('replaces the text in place instead of stacking a second row', async () => {
        await repository.saveText(encounterId, 'First');
        const first = await repository.findByEncounter(encounterId);
        await repository.saveText(encounterId, 'Second');

        const rows = await orm.em.find(EncounterNote, { encounterId });
        const note = await repository.findByEncounter(encounterId);
        expect(rows).toHaveLength(1);
        expect(rows[0].getUuid()).toBe(first?.getUuid());
        expect(note?.getText()).toBe('Second');
    });

    it('leaves no row behind when the note is emptied', async () => {
        await repository.saveText(encounterId, 'First');

        await repository.saveText(encounterId, '');

        expect(await repository.findByEncounter(encounterId)).toBeNull();
    });

    it('writes nothing when an empty note is saved on an encounter without one', async () => {
        await repository.saveText(encounterId, '');

        expect(await orm.em.find(EncounterNote, { encounterId })).toHaveLength(0);
    });

    it('deletes the note of the encounter', async () => {
        await repository.saveText(encounterId, 'First');

        await repository.deleteByEncounter(encounterId);

        expect(await repository.findByEncounter(encounterId)).toBeNull();
    });

    it('takes the note with a deleted encounter', async () => {
        await repository.saveText(encounterId, 'First');

        await orm.em.nativeDelete(Encounter, { uuid: encounterId });

        expect(await repository.findByEncounter(encounterId)).toBeNull();
    });
});
