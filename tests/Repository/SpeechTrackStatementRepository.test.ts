/**
 * SpeechTrackStatementRepository tests: the native track is stored one row per
 * finalized statement, the rows come back in engine order, and the last stored
 * end is the resume cursor a restarted analysis reads. A deleted or purged
 * encounter takes its track with it, whatever produced it.
 */

import type { MikroORM } from '@mikro-orm/sql';
import { SpeechStatement, SpeechWord } from 'on-device-speech';
import { ENTITY_CLASSES } from '@/Entity';
import { Encounter } from '@/Entity/Encounter';
import { SpeechTrackStatement } from '@/Entity/SpeechTrackStatement';
import { Therapist } from '@/Entity/Therapist';
import { TrackMode } from '@/Pipeline';
import type { SpeechTrackStatementRepository } from '@/Repository/SpeechTrackStatementRepository';
import { createTestOrm } from '../helpers/mikroOrm';

const SOURCE = 'speech-transcriber';

describe('SpeechTrackStatementRepository', () => {
    let orm: InstanceType<typeof MikroORM>;
    let therapist: Therapist;
    let encounter: Encounter;
    let repository: SpeechTrackStatementRepository;

    const statementOf = (text: string, startMs: number, endMs: number, confidence = 0.9): SpeechStatement =>
        new SpeechStatement(text, startMs, endMs, [new SpeechWord(text, startMs, endMs, confidence)]);

    const rowOf = (text: string, startMs: number, endMs: number, originMs = 0, mode: TrackMode = TrackMode.Complete) =>
        SpeechTrackStatement.create(
            encounter.getUuid(),
            SOURCE,
            mode,
            originMs,
            statementOf(text, startMs, endMs),
        );

    const encounterOf = async (path: string): Promise<Encounter> => {
        const created = new Encounter({ encryptedAudioPaths: [path], therapistId: therapist.uuid });
        await orm.em.persist(created);
        await orm.em.flush();

        return created;
    };

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        therapist = new Therapist({});
        await orm.em.persist(therapist);
        encounter = await encounterOf('/audio/session.dat');

        repository = orm.em.getRepository(SpeechTrackStatement) as unknown as SpeechTrackStatementRepository;
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('stores one row per statement with the fields of its engine', async () => {
        await repository.persistMany([rowOf('bonjour', 0, 400, 1500, TrackMode.Partial)]);

        const rows = await repository.findByEncounter(encounter.getUuid());
        const row = rows[0];

        expect(rows).toHaveLength(1);
        expect(row?.getSourceId()).toBe(SOURCE);
        expect(row?.getMode()).toBe(TrackMode.Partial);
        expect(row?.getOriginMs()).toBe(1500);
        expect(row?.getStartMs()).toBe(0);
        expect(row?.getEndMs()).toBe(400);
        expect(row?.getText()).toBe('bonjour');
        expect(row?.getWords()).toHaveLength(1);
    });

    it('orders the statements of every engine by start', async () => {
        await repository.persistMany([rowOf('late', 1200, 1800), rowOf('early', 0, 400)]);

        expect((await repository.findByEncounter(encounter.getUuid())).map((row) => row.getStartMs())).toEqual([0, 1200]);
    });

    it('reports the last stored end of one engine as its resume cursor', async () => {
        await repository.persistMany([rowOf('a', 0, 400), rowOf('b', 400, 1200)]);

        expect(await repository.findLastEndMs(encounter.getUuid(), SOURCE)).toBe(1200);
        expect(await repository.findLastEndMs(encounter.getUuid(), 'soda')).toBe(0);
        expect(await repository.findLastEndMs('no-such-encounter', SOURCE)).toBe(0);
    });

    it('deletes the statements of one encounter and keeps the others', async () => {
        const other = await encounterOf('/audio/other.dat');
        await repository.persistMany([rowOf('a', 0, 400)]);
        await repository.persistMany([
            SpeechTrackStatement.create(other.getUuid(), SOURCE, TrackMode.Complete, 0, statementOf('b', 0, 400)),
        ]);

        await repository.deleteByEncounter(encounter.getUuid());

        expect(await repository.findByEncounter(encounter.getUuid())).toEqual([]);
        expect(await repository.findByEncounter(other.getUuid())).toHaveLength(1);
    });

    it('cascades its rows with the encounter', async () => {
        await repository.persistMany([rowOf('a', 0, 400)]);

        const em = orm.em.fork();
        em.remove(em.getReference(Encounter, encounter.getUuid()));
        await em.flush();

        expect(await repository.findByEncounter(encounter.getUuid())).toEqual([]);
    });
});
