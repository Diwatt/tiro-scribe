/**
 * TrackStatementReader tests: the persisted native statements become the collation
 * tracks of the encounter. The engine clock is shifted onto the session timeline
 * before anything else reads it, so a native word lines up with the Whisper turn
 * of the same moment however many capture gaps the session carried.
 */

import type { MikroORM } from '@mikro-orm/sql';
import { SpeechStatement, SpeechWord } from 'on-device-speech';
import { Container } from '@/Core/Container';
import { ENTITY_CLASSES, SpeechTurn } from '@/Entity';
import { Encounter } from '@/Entity/Encounter';
import { SpeechTrackStatement } from '@/Entity/SpeechTrackStatement';
import { Therapist } from '@/Entity/Therapist';
import { PipelineException } from '@/Exception';
import { CollationRequest, TrackMode, TrackStatementReader, TranscriptCollator, TurnAgreement } from '@/Pipeline';
import type { SpeechTrackStatementRepository } from '@/Repository/SpeechTrackStatementRepository';
import { createTestOrm } from '../../helpers/mikroOrm';

const SOURCE = 'speech-transcriber';
const REFERENCE = 'whisper-large-v3-turbo-int8';

describe('TrackStatementReader', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let repository: SpeechTrackStatementRepository;
    let reader: TrackStatementReader;

    const statementAt = (text: string, startMs: number, endMs: number, confidence = 0.9): SpeechStatement =>
        new SpeechStatement(text, startMs, endMs, [new SpeechWord(text, startMs, endMs, confidence)]);

    const storeOf = (
        sourceId: string,
        originMs: number,
        mode: TrackMode,
        statements: readonly SpeechStatement[],
    ): Promise<void> =>
        repository.persistMany(
            statements.map((statement) =>
                SpeechTrackStatement.create(encounter.getUuid(), sourceId, mode, originMs, statement),
            ),
        );

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        const therapist = new Therapist({});
        await orm.em.persist(therapist);
        encounter = new Encounter({ encryptedAudioPaths: ['/audio/session.dat'], therapistId: therapist.uuid });
        await orm.em.persist(encounter);
        await orm.em.flush();

        repository = orm.em.getRepository(SpeechTrackStatement) as unknown as SpeechTrackStatementRepository;
        reader = new TrackStatementReader(repository);
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('shifts the engine clock onto the session timeline', async () => {
        await storeOf(SOURCE, 1500, TrackMode.Complete, [
            statementAt('bonjour', 0, 400, 0.9),
            statementAt('le monde', 400, 1200, 0.8),
        ]);

        const tracks = await reader.readTracks(encounter.getUuid());
        const track = tracks[0];

        expect(tracks).toHaveLength(1);
        expect(track?.sourceId).toBe(SOURCE);
        expect(track?.mode).toBe(TrackMode.Complete);
        expect(track?.statements.map((statement) => [statement.startMs, statement.endMs])).toEqual([
            [1500, 1900],
            [1900, 2700],
        ]);
        expect(track?.statements[1]?.words.map((word) => [word.text, word.startMs, word.endMs, word.confidence])).toEqual([
            ['le monde', 1900, 2700, 0.8],
        ]);
    });

    it('keeps the statements of one engine in chronological order', async () => {
        await repository.persist(SpeechTrackStatement.create(encounter.getUuid(), SOURCE, TrackMode.Complete, 0, statementAt('b', 400, 1200)));
        await repository.persist(SpeechTrackStatement.create(encounter.getUuid(), SOURCE, TrackMode.Complete, 0, statementAt('a', 0, 400)));

        const tracks = await reader.readTracks(encounter.getUuid());

        expect(tracks[0]?.statements.map((statement) => statement.text)).toEqual(['a', 'b']);
    });

    it('orders the complete engines before the partial ones', async () => {
        await storeOf('soda', 0, TrackMode.Partial, [statementAt('a', 0, 400, 0)]);
        await storeOf(SOURCE, 0, TrackMode.Complete, [statementAt('b', 0, 400)]);

        expect((await reader.readTracks(encounter.getUuid())).map((track) => track.sourceId)).toEqual([
            SOURCE,
            'soda',
        ]);
    });

    it('orders the engines of one capability alphabetically', async () => {
        await storeOf('soda', 0, TrackMode.Partial, [statementAt('a', 0, 400, 0)]);
        await storeOf(SOURCE, 0, TrackMode.Partial, [statementAt('b', 0, 400, 0)]);

        expect((await reader.readTracks(encounter.getUuid())).map((track) => track.sourceId)).toEqual([
            'soda',
            SOURCE,
        ]);
    });

    it('refuses a persisted mode the collation does not know', async () => {
        await repository.persist(
            SpeechTrackStatement.create(encounter.getUuid(), SOURCE, 'mystery', 0, statementAt('a', 0, 400)),
        );

        await expect(reader.readTracks(encounter.getUuid())).rejects.toThrow(PipelineException);
    });

    it('refuses a corrupted statement payload instead of leaking a parse error', async () => {
        await storeOf(SOURCE, 0, TrackMode.Complete, [statementAt('a', 0, 400)]);
        await orm.em.execute(`update speech_track_statements set words = '[{"text":"a"}]'`);

        await expect(reader.readTracks(encounter.getUuid())).rejects.toThrow(PipelineException);
    });

    it('reports no track for an encounter the capture never fed', async () => {
        expect(await reader.readTracks(encounter.getUuid())).toEqual([]);
    });

    it('lands the native words on the whisper timeline across a capture gap', async () => {
        await storeOf(SOURCE, 5000, TrackMode.Complete, [
            statementAt('Bonjour', 0, 400),
            statementAt('le monde', 400, 1200),
        ]);

        const tracks = await reader.readTracks(encounter.getUuid());
        const whisperTurn = new SpeechTurn('t1', 5000, 6200, 'Bonjour le monde', SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL, 0.9);
        const collated = Container.get(TranscriptCollator).collate(
            new CollationRequest([whisperTurn], REFERENCE, tracks, 'fr-FR'),
        );
        const turn = collated.turns[0];

        expect(turn?.getAgreement()).toBe(TurnAgreement.Agreed);
        expect(turn?.words.map((word) => [word.text, word.startMs])).toEqual([
            ['Bonjour', 5000],
            ['le', 5400],
            ['monde', 5400],
        ]);
    });
});
