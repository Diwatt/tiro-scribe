import { Encounter } from '@/Entity/Encounter';
import { Patient } from '@/Entity/Patient';
import { Therapist } from '@/Entity/Therapist';
import { TranscriptChunk } from '@/Entity/TranscriptChunk';
import { TranscriptSearchToken } from '@/Entity/TranscriptSearchToken';
import { Float32VectorCodec } from '@/Entity/Value/Float32VectorCodec';
import { TranscriptChunkRepository } from '@/Repository/TranscriptChunkRepository';
import { LexicalSearchScope } from '@/Repository/Value/LexicalSearchScope';
import { createTestOrm } from '../helpers/mikroOrm';

describe('TranscriptChunkRepository', () => {
    let orm: Awaited<ReturnType<typeof createTestOrm>>;

    beforeEach(async () => {
        orm = await createTestOrm([Therapist, Patient, Encounter, TranscriptChunk, TranscriptSearchToken]);
    });

    afterEach(async () => {
        await orm.close(true);
    });

    const makeRepository = (): TranscriptChunkRepository =>
        orm.em.getRepository(TranscriptChunk) as TranscriptChunkRepository;

    const createEncounter = async (patientId: string | null = null): Promise<Encounter> => {
        const em = orm.em.fork();
        const therapist = new Therapist();
        await em.upsert(therapist);
        const encounter = new Encounter({ therapistId: therapist.uuid, patientId });
        await em.upsert(encounter);

        return encounter;
    };

    const createPatient = async (): Promise<Patient> => {
        const em = orm.em.fork();
        const patient = new Patient();
        await em.upsert(patient);

        return patient;
    };

    const makeChunk = (
        encounterId: string,
        options: {
            embedding?: Float32Array;
            endMs?: number;
            modelName?: string;
            modelVersion?: string;
            speakerLabel?: string;
            startIndex: number;
            startMs?: number;
            text: string;
        },
    ): TranscriptChunk => {
        const embedding = options.embedding ?? Float32Array.of(1, 0, 0, 0);

        return new TranscriptChunk({
            encounterId,
            speakerLabel: options.speakerLabel ?? 'T',
            text: options.text,
            startMs: options.startMs ?? options.startIndex * 1_000,
            endMs: options.endMs ?? options.startIndex * 1_000 + 900,
            speechTurnStartIndex: options.startIndex,
            speechTurnEndIndex: options.startIndex,
            embedding: Float32VectorCodec.encode(embedding),
            dimension: embedding.length,
            modelName: options.modelName ?? 'paraphrase-multilingual-minilm-l12-v2',
            modelVersion: options.modelVersion ?? '8da4w',
        });
    };

    it('round-trips the float32 little-endian embedding blob', async () => {
        const encounter = await createEncounter();
        const embedding = Float32Array.of(0.5, -0.25, 0.125, 0.75);
        await makeRepository().persistBatch([makeChunk(encounter.uuid, { startIndex: 0, text: 'bonjour', embedding })]);
        orm.em.clear();

        const [stored] = await makeRepository().findByEncounter(encounter.uuid);

        expect(stored?.getEmbedding()).toBeInstanceOf(Float32Array);
        expect(Array.from(stored?.getEmbedding() ?? [])).toEqual([0.5, -0.25, 0.125, 0.75]);
        expect(Array.from(stored?.getEmbeddingBlob() ?? [])).toEqual(Array.from(Float32VectorCodec.encode(embedding)));
        expect(stored?.getDimension()).toBe(4);
    });

    it('orders findByEncounter by speech turn start index', async () => {
        const encounter = await createEncounter();
        const repository = makeRepository();
        await repository.persistBatch([
            makeChunk(encounter.uuid, { startIndex: 2, text: 'troisieme' }),
            makeChunk(encounter.uuid, { startIndex: 0, text: 'premier' }),
        ]);
        orm.em.clear();

        const chunks = await repository.findByEncounter(encounter.uuid);

        expect(chunks.map((chunk) => chunk.getSpeechTurnStartIndex())).toEqual([0, 2]);
    });

    it('upserts idempotently, keeps the row identity and rebuilds its tokens', async () => {
        const encounter = await createEncounter();
        const repository = makeRepository();
        const first = makeChunk(encounter.uuid, { startIndex: 1, text: 'premier texte' });
        await repository.persistBatch([first]);

        const updated = makeChunk(encounter.uuid, {
            startIndex: 1,
            text: 'texte corrige',
            embedding: Float32Array.of(0, 1, 0, 0),
        });
        await repository.persistBatch([updated]);
        orm.em.clear();

        const chunks = await repository.findByEncounter(encounter.uuid);

        expect(chunks).toHaveLength(1);
        expect(chunks[0]?.getUuid()).toBe(first.getUuid());
        expect(chunks[0]?.getText()).toBe('texte corrige');
        expect(Array.from(chunks[0]?.getEmbedding() ?? [])).toEqual([0, 1, 0, 0]);
        expect(await orm.em.count(TranscriptSearchToken, { chunkId: first.getUuid() })).toBe(2);
        expect(await repository.searchLexical('premier', new LexicalSearchScope())).toEqual([]);
        expect((await repository.searchLexical('corrige', new LexicalSearchScope()))[0]?.hasExactMatch).toBe(true);
    });

    it('ignores an empty batch', async () => {
        const repository = makeRepository();

        await expect(repository.persistBatch([])).resolves.toBeUndefined();
        orm.em.clear();
        expect(await orm.em.count(TranscriptChunk)).toBe(0);
    });

    it('announces every chunk write and deletion to its subscribers', async () => {
        const encounter = await createEncounter();
        const repository = makeRepository();
        const listener = jest.fn();
        const unsubscribe = repository.onChunksChanged(listener);

        await repository.persistBatch([makeChunk(encounter.uuid, { startIndex: 0, text: 'bonjour' })]);
        expect(listener).toHaveBeenCalledTimes(1);

        await repository.deleteForEncounter(encounter.uuid);
        expect(listener).toHaveBeenCalledTimes(2);

        unsubscribe();
        await repository.persistBatch([makeChunk(encounter.uuid, { startIndex: 0, text: 'bonjour' })]);
        expect(listener).toHaveBeenCalledTimes(2);
    });

    it('reports current model chunks only for the matching model identity', async () => {
        const encounter = await createEncounter();
        await makeRepository().persistBatch([makeChunk(encounter.uuid, { startIndex: 0, text: 'bonjour' })]);

        expect(
            await makeRepository().hasCurrentModelChunks(
                encounter.uuid,
                'paraphrase-multilingual-minilm-l12-v2',
                '8da4w',
            ),
        ).toBe(true);
        expect(await makeRepository().hasCurrentModelChunks(encounter.uuid, 'other-model', '8da4w')).toBe(false);
        expect(
            await makeRepository().hasCurrentModelChunks(encounter.uuid, 'paraphrase-multilingual-minilm-l12-v2', '1.0.0'),
        ).toBe(false);
        expect(await makeRepository().hasCurrentModelChunks('unknown-encounter', 'other-model', '1')).toBe(false);
    });

    it('finds a patient chunks across encounters, ordered by start time', async () => {
        const patient = await createPatient();
        const otherPatient = await createPatient();
        const firstEncounter = await createEncounter(patient.uuid);
        const secondEncounter = await createEncounter(patient.uuid);
        const foreignEncounter = await createEncounter(otherPatient.uuid);
        const unattachedEncounter = await createEncounter();
        const repository = makeRepository();
        await repository.persistBatch([
            makeChunk(firstEncounter.uuid, { startIndex: 0, startMs: 5_000, text: 'plus tard' }),
            makeChunk(secondEncounter.uuid, { startIndex: 0, startMs: 1_000, text: 'plus tot' }),
            makeChunk(foreignEncounter.uuid, { startIndex: 0, text: 'autre patient' }),
            makeChunk(unattachedEncounter.uuid, { startIndex: 0, text: 'sans patient' }),
        ]);
        orm.em.clear();

        const chunks = await repository.findByPatient(patient.uuid);

        expect(chunks.map((chunk) => chunk.getText())).toEqual(['plus tot', 'plus tard']);
    });

    it('narrows a patient lookup by speaker label and model name', async () => {
        const patient = await createPatient();
        const encounter = await createEncounter(patient.uuid);
        const repository = makeRepository();
        await repository.persistBatch([
            makeChunk(encounter.uuid, { startIndex: 0, speakerLabel: 'T', text: 'therapeute' }),
            makeChunk(encounter.uuid, { startIndex: 1, speakerLabel: 'P', text: 'patient' }),
            makeChunk(encounter.uuid, {
                startIndex: 2,
                speakerLabel: 'P',
                text: 'autre modele',
                modelName: 'other-model',
            }),
        ]);
        orm.em.clear();

        const patientsOnly = await repository.findByPatient(patient.uuid, 'P');
        const otherModelOnly = await repository.findByPatient(patient.uuid, 'P', 'other-model');

        expect(patientsOnly.map((chunk) => chunk.getText())).toEqual(['patient', 'autre modele']);
        expect(otherModelOnly.map((chunk) => chunk.getText())).toEqual(['autre modele']);
    });

    it('deletes every chunk and token of one encounter and leaves the others intact', async () => {
        const keptEncounter = await createEncounter();
        const deletedEncounter = await createEncounter();
        const repository = makeRepository();
        await repository.persistBatch([
            makeChunk(keptEncounter.uuid, { startIndex: 0, text: 'conserve' }),
            makeChunk(deletedEncounter.uuid, { startIndex: 0, text: 'supprime' }),
        ]);

        await repository.deleteForEncounter(deletedEncounter.uuid);
        orm.em.clear();

        expect(await repository.findByEncounter(deletedEncounter.uuid)).toEqual([]);
        expect(await orm.em.count(TranscriptSearchToken, { encounterId: deletedEncounter.uuid })).toBe(0);
        expect((await repository.findByEncounter(keptEncounter.uuid)).map((chunk) => chunk.getText())).toEqual([
            'conserve',
        ]);
        expect(
            await repository.searchLexical('supprime', new LexicalSearchScope([deletedEncounter.uuid])),
        ).toEqual([]);
    });

    it('cascades the chunk and token deletion when the encounter is deleted', async () => {
        const encounter = await createEncounter();
        const repository = makeRepository();
        await repository.persistBatch([makeChunk(encounter.uuid, { startIndex: 0, text: 'insomnie chronique' })]);
        const em = orm.em.fork();

        await em.nativeDelete(Encounter, encounter.uuid);
        orm.em.clear();

        expect(await repository.findByEncounter(encounter.uuid)).toEqual([]);
        expect(await orm.em.count(TranscriptSearchToken, { encounterId: encounter.uuid })).toBe(0);
        expect(await repository.searchLexical('insomnie', new LexicalSearchScope())).toEqual([]);
    });

    it('finds an exact token match and flags it as exact', async () => {
        const encounter = await createEncounter();
        const repository = makeRepository();
        await repository.persistBatch([
            makeChunk(encounter.uuid, { startIndex: 0, text: 'Le patient décrit une insomnie chronique.' }),
        ]);
        orm.em.clear();

        const matches = await repository.searchLexical('insomnie', new LexicalSearchScope());

        expect(matches).toHaveLength(1);
        expect(matches[0]?.chunk.getText()).toBe('Le patient décrit une insomnie chronique.');
        expect(matches[0]?.hasExactMatch).toBe(true);
    });

    it('matches a phonetic spelling variant and flags it as phonetic only', async () => {
        const encounter = await createEncounter();
        const repository = makeRepository();
        await repository.persistBatch([makeChunk(encounter.uuid, { startIndex: 0, text: 'Il parle de sa mère.' })]);
        orm.em.clear();

        const matches = await repository.searchLexical('maire', new LexicalSearchScope());

        expect(matches).toHaveLength(1);
        expect(matches[0]?.chunk.getText()).toBe('Il parle de sa mère.');
        expect(matches[0]?.hasExactMatch).toBe(false);
    });

    it('matches simple plurals through the token prefix', async () => {
        const encounter = await createEncounter();
        const repository = makeRepository();
        await repository.persistBatch([makeChunk(encounter.uuid, { startIndex: 0, text: 'Plusieurs insomnies.' })]);
        orm.em.clear();

        const matches = await repository.searchLexical('insomnie', new LexicalSearchScope());

        expect(matches).toHaveLength(1);
        expect(matches[0]?.hasExactMatch).toBe(true);
    });

    it('ranks an exact match above a phonetic-only match', async () => {
        const encounter = await createEncounter();
        const repository = makeRepository();
        await repository.persistBatch([
            makeChunk(encounter.uuid, { startIndex: 0, text: 'Le maire est venu.' }),
            makeChunk(encounter.uuid, { startIndex: 1, text: 'Sa mère est venue.' }),
        ]);
        orm.em.clear();

        const matches = await repository.searchLexical('maire', new LexicalSearchScope());

        expect(matches.map((match) => match.chunk.getText())).toEqual(['Le maire est venu.', 'Sa mère est venue.']);
        expect(matches.map((match) => match.hasExactMatch)).toEqual([true, false]);
    });

    it('searches every patient by default and narrows on patientId when given', async () => {
        const firstPatient = await createPatient();
        const secondPatient = await createPatient();
        const firstEncounter = await createEncounter(firstPatient.uuid);
        const secondEncounter = await createEncounter(secondPatient.uuid);
        const repository = makeRepository();
        await repository.persistBatch([
            makeChunk(firstEncounter.uuid, { startIndex: 0, text: 'douleur au genou' }),
            makeChunk(secondEncounter.uuid, { startIndex: 0, text: 'douleur au dos' }),
        ]);
        orm.em.clear();

        const allPatients = await repository.searchLexical('douleur', new LexicalSearchScope());
        const firstPatientOnly = await repository.searchLexical(
            'douleur',
            new LexicalSearchScope(null, firstPatient.uuid),
        );

        expect(allPatients).toHaveLength(2);
        expect(firstPatientOnly).toHaveLength(1);
        expect(firstPatientOnly[0]?.chunk.getText()).toBe('douleur au genou');
    });

    it('narrows the lexical search by encounter scope, speaker label and limit', async () => {
        const patient = await createPatient();
        const firstEncounter = await createEncounter(patient.uuid);
        const secondEncounter = await createEncounter(patient.uuid);
        const repository = makeRepository();
        await repository.persistBatch([
            makeChunk(firstEncounter.uuid, { startIndex: 0, speakerLabel: 'T', text: 'Parle de son insomnie.' }),
            makeChunk(firstEncounter.uuid, {
                startIndex: 1,
                speakerLabel: 'P',
                text: 'Insomnie insomnie depuis trois semaines.',
            }),
            makeChunk(secondEncounter.uuid, { startIndex: 0, speakerLabel: 'T', text: 'Autre insomnie evoquee.' }),
        ]);
        orm.em.clear();

        const byEncounter = await repository.searchLexical(
            'insomnie',
            new LexicalSearchScope([secondEncounter.uuid]),
        );
        const bySpeaker = await repository.searchLexical(
            'insomnie',
            new LexicalSearchScope(null, patient.uuid, 'P'),
        );
        const limited = await repository.searchLexical('insomnie', new LexicalSearchScope(null, null, null, 1));

        expect(byEncounter.map((match) => match.chunk.getText())).toEqual(['Autre insomnie evoquee.']);
        expect(bySpeaker.map((match) => match.chunk.getText())).toEqual(['Insomnie insomnie depuis trois semaines.']);
        expect(limited).toHaveLength(1);
        expect(limited[0]?.chunk.getText()).toBe('Insomnie insomnie depuis trois semaines.');
    });

    it('matches accented text without diacritics', async () => {
        const encounter = await createEncounter();
        const repository = makeRepository();
        await repository.persistBatch([
            makeChunk(encounter.uuid, { startIndex: 0, text: 'Le patient décrit son éloignement familial.' }),
        ]);
        orm.em.clear();

        const matches = await repository.searchLexical('eloignement', new LexicalSearchScope());

        expect(matches).toHaveLength(1);
        expect(matches[0]?.hasExactMatch).toBe(true);
    });

    it('answers no match for an empty or too-short query, a zero limit or an empty encounter scope', async () => {
        const encounter = await createEncounter();
        const repository = makeRepository();
        await repository.persistBatch([makeChunk(encounter.uuid, { startIndex: 0, text: 'bonjour' })]);

        expect(await repository.searchLexical('   ', new LexicalSearchScope())).toEqual([]);
        expect(await repository.searchLexical('a', new LexicalSearchScope())).toEqual([]);
        expect(await repository.searchLexical('bonjour', new LexicalSearchScope(null, null, null, 0))).toEqual([]);
        expect(await repository.searchLexical('bonjour', new LexicalSearchScope([]))).toEqual([]);
    });

    it('inflects the query with the inflector of the scope language tag', async () => {
        const encounter = await createEncounter();
        const repository = makeRepository();
        await repository.persistBatch([
            makeChunk(encounter.uuid, { startIndex: 0, text: 'She talks about several therapies.' }),
        ]);
        orm.em.clear();

        const english = await repository.searchLexical(
            'therapy',
            new LexicalSearchScope(null, null, null, 20, 'en'),
        );
        const french = await repository.searchLexical('therapy', new LexicalSearchScope());

        expect(english).toHaveLength(1);
        expect(english[0]?.hasExactMatch).toBe(true);
        expect(french).toEqual([]);
    });

    it('lists every chunk filtered by speaker label and model name', async () => {
        const encounter = await createEncounter();
        const repository = makeRepository();
        await repository.persistBatch([
            makeChunk(encounter.uuid, { startIndex: 0, speakerLabel: 'T', startMs: 0, text: 'premier' }),
            makeChunk(encounter.uuid, { startIndex: 1, speakerLabel: 'P', startMs: 1_000, text: 'second' }),
            makeChunk(encounter.uuid, {
                startIndex: 2,
                speakerLabel: 'P',
                startMs: 2_000,
                text: 'troisieme',
                modelName: 'other-model',
            }),
        ]);
        orm.em.clear();

        const allChunks = await repository.findByFilter();
        const patientsOnly = await repository.findByFilter('P');
        const otherModelOnly = await repository.findByFilter(null, 'other-model');

        expect(allChunks).toHaveLength(3);
        expect(patientsOnly.map((chunk) => chunk.getText())).toEqual(['second', 'troisieme']);
        expect(otherModelOnly.map((chunk) => chunk.getText())).toEqual(['troisieme']);
    });

    it('persists the chunks of one long turn that share its start index at different times', async () => {
        const encounter = await createEncounter();
        const repository = makeRepository();
        await repository.persistBatch([
            makeChunk(encounter.uuid, { startIndex: 0, startMs: 0, endMs: 45_000, text: 'premiere partie' }),
            makeChunk(encounter.uuid, { startIndex: 0, startMs: 45_000, endMs: 90_000, text: 'seconde partie' }),
        ]);
        orm.em.clear();

        const chunks = await repository.findByEncounter(encounter.uuid);

        expect(chunks).toHaveLength(2);
        expect(chunks.map((chunk) => chunk.getText())).toEqual(['premiere partie', 'seconde partie']);
    });
});
