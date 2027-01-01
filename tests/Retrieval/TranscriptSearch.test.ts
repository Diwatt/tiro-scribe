import type { AppLogger } from '@/Core/AppLogger';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter } from '@/Entity/Encounter';
import { TranscriptChunk } from '@/Entity/TranscriptChunk';
import { Float32VectorCodec } from '@/Entity/Value/Float32VectorCodec';
import type { TextEmbedderRunner } from '@/InferenceModel';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { TranscriptChunkRepository, TranscriptChunkMatch } from '@/Repository';
import type { LexicalSearchScope } from '@/Repository/Value/LexicalSearchScope';
import { EvolutionBuilder, SearchResultRanker, PatientSearchRequest, SearchCandidateCollection, TranscriptSearch } from '@/Retrieval';
import { ChunkVector, PatientChunkVectorLoader } from '@/Service';

dayjs.extend(utc);

const MODEL_NAME = 'paraphrase-multilingual-minilm-l12-v2';
const MODEL_VERSION = '8da4w';
const QUERY_VECTOR = Float32Array.of(1);

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const makeEncounter = (
    uuid: string,
    patientId: string | null,
    createdAt: string,
    languageTag = 'fr',
): Encounter =>
    new Encounter({
        uuid,
        therapistId: 'therapist-1',
        patientId,
        createdAt: dayjs.utc(createdAt),
        languageTag,
    });

const makeChunk = (
    uuid: string,
    encounterId: string,
    options: {
        similarity?: number;
        speakerLabel?: string;
        startMs?: number;
        endMs?: number;
        text?: string;
    } = {},
): TranscriptChunk => {
    const embedding = Float32Array.of(options.similarity ?? 0);

    return new TranscriptChunk({
        uuid,
        encounterId,
        speakerLabel: options.speakerLabel ?? 'patient',
        text: options.text ?? `texte ${uuid}`,
        startMs: options.startMs ?? 0,
        endMs: options.endMs ?? 1_000,
        speechTurnStartIndex: 0,
        speechTurnEndIndex: 0,
        embedding: Float32VectorCodec.encode(embedding),
        dimension: embedding.length,
        modelName: MODEL_NAME,
        modelVersion: MODEL_VERSION,
    });
};

const matchOf = (chunk: TranscriptChunk, hasExactMatch: boolean): TranscriptChunkMatch =>
    ({ chunk, hasExactMatch }) as TranscriptChunkMatch;

class FakeChunkRepository {
    public lexicalMatches: TranscriptChunkMatch[] = [];
    public readonly searchLexical = jest.fn(
        async (_query: string, _scope: LexicalSearchScope): Promise<TranscriptChunkMatch[]> => this.lexicalMatches,
    );
}

class FakeVectorLoader {
    public vectorsByPatient = new Map<string, readonly ChunkVector[]>();
    public readonly getVectors = jest.fn(async (patientId: string): Promise<readonly ChunkVector[]> =>
        this.vectorsByPatient.get(patientId) ?? [],
    );
}

class FakeEncounterRepository {
    public encounters: Encounter[] = [];
    public readonly findByPatient = jest.fn(async (patientId: string): Promise<Encounter[]> =>
        this.encounters.filter((encounter) => encounter.getPatientId() === patientId),
    );
}

const makeHarness = (queryVector: Float32Array = QUERY_VECTOR) => {
    const chunkRepository = new FakeChunkRepository();
    const vectorLoader = new FakeVectorLoader();
    const encounterRepository = new FakeEncounterRepository();
    const embedder = { embed: jest.fn(async (): Promise<Float32Array> => queryVector) };
    const service = new TranscriptSearch(
        chunkRepository as unknown as TranscriptChunkRepository,
        vectorLoader as unknown as PatientChunkVectorLoader,
        encounterRepository as unknown as EncounterRepository,
        embedder as unknown as TextEmbedderRunner,
        new SearchResultRanker(),
        new EvolutionBuilder(),
        makeLogger(),
    );

    return { chunkRepository, encounterRepository, embedder, service, vectorLoader };
};

const vectorsOf = (chunks: readonly TranscriptChunk[]): ChunkVector[] =>
    chunks.map((chunk) => new ChunkVector(chunk, chunk.getEmbedding()));

const patientRequestOf = (topK?: number, speakerLabel: string | null = null): PatientSearchRequest =>
    new PatientSearchRequest('patient-1', topK ?? PatientSearchRequest.DEFAULT_TOP_K, speakerLabel);

describe(TranscriptSearch, () => {
    describe('searchPatient', () => {
        it('runs one embed, one vectors read and one lexical search for both tabs', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [
                makeEncounter('encounter-1', 'patient-1', '2026-01-01'),
                makeEncounter('encounter-2', 'patient-1', '2026-01-02'),
            ];
            const firstChunk = makeChunk('chunk-first', 'encounter-1', { similarity: 0.9 });
            const secondChunk = makeChunk('chunk-second', 'encounter-2', { similarity: 0.2 });
            harness.vectorLoader.vectorsByPatient.set('patient-1', vectorsOf([firstChunk, secondChunk]));
            harness.chunkRepository.lexicalMatches = [matchOf(secondChunk, true)];

            const result = await harness.service.searchPatient('mere', patientRequestOf());

            expect(harness.embedder.embed).toHaveBeenCalledTimes(1);
            expect(harness.embedder.embed).toHaveBeenCalledWith('mere');
            expect(harness.vectorLoader.getVectors).toHaveBeenCalledTimes(1);
            expect(harness.vectorLoader.getVectors).toHaveBeenCalledWith('patient-1');
            expect(harness.encounterRepository.findByPatient).toHaveBeenCalledTimes(1);
            expect(harness.chunkRepository.searchLexical).toHaveBeenCalledTimes(1);
            expect(result.passages.results.map((hit) => hit.provenance.chunkId).sort()).toEqual(['chunk-first', 'chunk-second']);
            expect(result.evolution.encounters.map((presence) => presence.encounterId)).toEqual([
                'encounter-1',
                'encounter-2',
            ]);
        });

        it('merges the dense and lexical rankings with RRF and carries the hit provenance', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [
                makeEncounter('encounter-1', 'patient-1', '2026-01-01'),
                makeEncounter('encounter-2', 'patient-1', '2026-01-02'),
            ];
            const denseLeader = makeChunk('chunk-a', 'encounter-1', { similarity: 1, startMs: 10, endMs: 900 });
            const lexicalLeader = makeChunk('chunk-b', 'encounter-2', { similarity: 0.8 });
            const fusedOnly = makeChunk('chunk-c', 'encounter-1', { similarity: 0.7 });
            const chunks = [denseLeader, lexicalLeader, fusedOnly];
            harness.vectorLoader.vectorsByPatient.set('patient-1', vectorsOf(chunks));
            harness.chunkRepository.lexicalMatches = [matchOf(lexicalLeader, true), matchOf(fusedOnly, false)];

            const result = await harness.service.searchPatient('mere', patientRequestOf(5));

            expect(result.passages.results.map((hit) => hit.provenance.chunkId)).toEqual(['chunk-b', 'chunk-c', 'chunk-a']);
            const lexicalHit = result.passages.results[0] as (typeof result.passages.results)[number];
            expect(lexicalHit.provenance.encounterId).toBe('encounter-2');
            expect(lexicalHit.patientId).toBe('patient-1');
            expect(lexicalHit.score.isExactMatch).toBe(true);
            expect(lexicalHit.score.denseSimilarity).toBeCloseTo(0.8, 6);
            expect(lexicalHit.score.rrfScore).toBeCloseTo(1 / 61 + 1 / 62, 10);
            const fusedHit = result.passages.results[1] as (typeof result.passages.results)[number];
            expect(fusedHit.score.isExactMatch).toBe(false);
            expect(fusedHit.score.rrfScore).toBeCloseTo(1 / 63 + 1 / 62, 10);
            const denseOnlyHit = result.passages.results[2] as (typeof result.passages.results)[number];
            expect(denseOnlyHit.score.isExactMatch).toBe(false);
            expect(denseOnlyHit.score.rrfScore).toBeCloseTo(1 / 61, 10);
            expect(denseOnlyHit.provenance.startMs).toBe(10);
            expect(denseOnlyHit.provenance.endMs).toBe(900);
            expect(denseOnlyHit.text).toBe('texte chunk-a');
            expect(denseOnlyHit.speakerLabel).toBe('patient');
            expect(result.passages.totalPassageCount).toBe(3);
            expect(result.passages.totalEncounterCount).toBe(2);
        });

        it('caps the fused hits at topK while counting the whole searched scope', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [makeEncounter('encounter-1', 'patient-1', '2026-01-01')];
            const chunks = [
                makeChunk('chunk-a', 'encounter-1', { similarity: 0.9 }),
                makeChunk('chunk-b', 'encounter-1', { similarity: 0.8 }),
                makeChunk('chunk-c', 'encounter-1', { similarity: 0.7 }),
            ];
            harness.vectorLoader.vectorsByPatient.set('patient-1', vectorsOf(chunks));

            const result = await harness.service.searchPatient('mere', patientRequestOf(2));

            expect(result.passages.results).toHaveLength(2);
            expect(result.passages.totalPassageCount).toBe(3);
            expect(result.passages.totalEncounterCount).toBe(1);
            expect(result.evolution.encounters[0]?.results).toHaveLength(3);
        });

        it('applies the 0.42 and 0.55 dense floors', () => {
            expect(SearchCandidateCollection.MIN_DENSE_SIMILARITY).toBe(0.42);
            expect(SearchCandidateCollection.EXACT_MATCH_MIN_DENSE_SIMILARITY).toBe(0.55);
        });

        it('drops the dense tail below the 0.42 floor when no exact word answered', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [makeEncounter('encounter-1', 'patient-1', '2026-01-01')];
            const chunks = [
                makeChunk('chunk-close', 'encounter-1', { similarity: 0.9 }),
                makeChunk('chunk-far', 'encounter-1', { similarity: SearchCandidateCollection.MIN_DENSE_SIMILARITY - 0.01 }),
            ];
            harness.vectorLoader.vectorsByPatient.set('patient-1', vectorsOf(chunks));

            const result = await harness.service.searchPatient('mere', patientRequestOf());

            expect(result.passages.results.map((hit) => hit.provenance.chunkId)).toEqual(['chunk-close']);
        });

        it('keeps a phonetically matched chunk below the dense floor when no exact word answered', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [makeEncounter('encounter-1', 'patient-1', '2026-01-01')];
            const lexicalOnly = makeChunk('chunk-lexical', 'encounter-1', { similarity: 0.1 });
            const chunks = [makeChunk('chunk-close', 'encounter-1', { similarity: 0.9 }), lexicalOnly];
            harness.vectorLoader.vectorsByPatient.set('patient-1', vectorsOf(chunks));
            harness.chunkRepository.lexicalMatches = [matchOf(lexicalOnly, false)];

            const result = await harness.service.searchPatient('mere', patientRequestOf());

            expect(result.passages.results.map((hit) => hit.provenance.chunkId).sort()).toEqual(['chunk-close', 'chunk-lexical']);
        });

        it('drops a weak close meaning once exact words answer the query', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [makeEncounter('encounter-1', 'patient-1', '2026-01-01')];
            const exactHit = makeChunk('chunk-exact', 'encounter-1', { similarity: 0.3 });
            const weakDense = makeChunk('chunk-weak-dense', 'encounter-1', { similarity: 0.47 });
            const strongDense = makeChunk('chunk-strong-dense', 'encounter-1', { similarity: 0.8 });
            harness.vectorLoader.vectorsByPatient.set('patient-1', vectorsOf([exactHit, weakDense, strongDense]));
            harness.chunkRepository.lexicalMatches = [matchOf(exactHit, true)];

            const result = await harness.service.searchPatient('marc aurel', patientRequestOf());

            expect(result.passages.results.map((hit) => hit.provenance.chunkId).sort()).toEqual(['chunk-exact', 'chunk-strong-dense']);
        });

        it('drops a phonetic-only match below the strong floor beside exact words', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [makeEncounter('encounter-1', 'patient-1', '2026-01-01')];
            const exactHit = makeChunk('chunk-exact', 'encounter-1', { similarity: 0.4 });
            const phoneticHit = makeChunk('chunk-phonetic', 'encounter-1', { similarity: 0.2 });
            harness.vectorLoader.vectorsByPatient.set('patient-1', vectorsOf([exactHit, phoneticHit]));
            harness.chunkRepository.lexicalMatches = [matchOf(phoneticHit, false), matchOf(exactHit, true)];

            const result = await harness.service.searchPatient('marc aurel', patientRequestOf());

            expect(result.passages.results.map((hit) => hit.provenance.chunkId)).toEqual(['chunk-exact']);
        });

        it('keeps the speaker filter on the vectors and on the lexical scope', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [makeEncounter('encounter-1', 'patient-1', '2026-01-01')];
            const patientChunk = makeChunk('chunk-patient', 'encounter-1', { similarity: 0.5, speakerLabel: 'patient' });
            const therapistChunk = makeChunk('chunk-therapist', 'encounter-1', {
                similarity: 0.9,
                speakerLabel: 'therapist',
            });
            harness.vectorLoader.vectorsByPatient.set('patient-1', vectorsOf([patientChunk, therapistChunk]));

            const everySpeaker = await harness.service.searchPatient('mere', patientRequestOf());
            expect(everySpeaker.passages.results.map((hit) => hit.provenance.chunkId)).toEqual(['chunk-therapist', 'chunk-patient']);
            expect(harness.chunkRepository.searchLexical.mock.calls[0]?.[1]?.speakerLabel).toBeNull();

            harness.chunkRepository.searchLexical.mockClear();
            const patientsOnly = await harness.service.searchPatient('mere', patientRequestOf(undefined, 'patient'));
            expect(patientsOnly.passages.results.map((hit) => hit.provenance.chunkId)).toEqual(['chunk-patient']);
            expect(harness.chunkRepository.searchLexical.mock.calls[0]?.[1]?.speakerLabel).toBe('patient');
            expect(patientsOnly.evolution.encounters[0]?.results.map((hit) => hit.provenance.chunkId)).toEqual(['chunk-patient']);
        });

        it('narrows the lexical scope to the patient and the searched passages', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [makeEncounter('encounter-1', 'patient-1', '2026-01-01')];
            const chunk = makeChunk('chunk-a', 'encounter-1', { similarity: 0.9 });
            harness.vectorLoader.vectorsByPatient.set('patient-1', vectorsOf([chunk]));

            await harness.service.searchPatient('mere', patientRequestOf());

            const scope = harness.chunkRepository.searchLexical.mock.calls[0]?.[1] as LexicalSearchScope;
            expect(harness.chunkRepository.searchLexical.mock.calls[0]?.[0]).toBe('mere');
            expect(scope.patientId).toBe('patient-1');
            expect(scope.encounterIds).toBeNull();
            expect(scope.limit).toBe(1);
            expect(scope.languageTag).toBe('fr');
        });

        it('lists every encounter chronologically, absent ones explicit, with the indexed count', async () => {
            const harness = makeHarness();
            const firstEncounter = makeEncounter('encounter-1', 'patient-1', '2026-01-01');
            const secondEncounter = makeEncounter('encounter-2', 'patient-1', '2026-01-02');
            const thirdEncounter = makeEncounter('encounter-3', 'patient-1', '2026-01-03');
            harness.encounterRepository.encounters = [thirdEncounter, secondEncounter, firstEncounter];
            const absentChunk = makeChunk('chunk-absent', 'encounter-1', { similarity: 0.1 });
            const bestChunk = makeChunk('chunk-best', 'encounter-2', { similarity: 0.8, startMs: 100 });
            const otherChunk = makeChunk('chunk-other', 'encounter-1', { similarity: 0.6, startMs: 2_000 });
            harness.vectorLoader.vectorsByPatient.set(
                'patient-1',
                vectorsOf([absentChunk, bestChunk, otherChunk]),
            );

            const result = await harness.service.searchPatient('mere', patientRequestOf());

            expect(result.evolution.encounters.map((presence) => presence.encounterId)).toEqual([
                'encounter-1',
                'encounter-2',
                'encounter-3',
            ]);
            const first = result.evolution.encounters[0];
            expect(first?.isIndexed).toBe(true);
            expect(first?.isPresent).toBe(true);
            expect(first?.results.map((hit) => hit.provenance.chunkId)).toEqual(['chunk-other']);
            const second = result.evolution.encounters[1];
            expect(second?.isIndexed).toBe(true);
            expect(second?.isPresent).toBe(true);
            expect(second?.results.map((hit) => hit.provenance.chunkId)).toEqual(['chunk-best']);
            expect(second?.results[0]?.patientId).toBe('patient-1');
            expect(second?.results[0]?.score.denseSimilarity).toBeCloseTo(0.8, 6);
            expect(second?.results[0]?.score.rrfScore).toBeNull();
            expect(second?.results[0]?.provenance.startMs).toBe(100);
            const third = result.evolution.encounters[2];
            expect(third?.isIndexed).toBe(false);
            expect(third?.isPresent).toBe(false);
            expect(third?.results).toEqual([]);
            expect(result.evolution.indexedEncounterCount).toBe(2);
            expect(result.evolution.totalEncounterCount).toBe(3);
        });

        it('lists the relevant passages of an encounter exact words first, then by similarity', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [makeEncounter('encounter-1', 'patient-1', '2026-01-01')];
            const exactChunk = makeChunk('chunk-exact', 'encounter-1', { similarity: 0.3 });
            const denseChunk = makeChunk('chunk-dense', 'encounter-1', { similarity: 0.9 });
            const weakChunk = makeChunk('chunk-weak', 'encounter-1', { similarity: 0.47 });
            harness.vectorLoader.vectorsByPatient.set(
                'patient-1',
                vectorsOf([exactChunk, denseChunk, weakChunk]),
            );
            harness.chunkRepository.lexicalMatches = [matchOf(exactChunk, true)];

            const result = await harness.service.searchPatient('marc aurel', patientRequestOf());
            const presence = result.evolution.encounters[0];

            expect(presence?.results.map((hit) => hit.provenance.chunkId)).toEqual(['chunk-exact', 'chunk-dense']);
            expect(presence?.results[0]?.score.isExactMatch).toBe(true);
            expect(presence?.results[1]?.score.isExactMatch).toBe(false);
        });

        it('reads the two tabs from the same filtered passages', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [
                makeEncounter('encounter-1', 'patient-1', '2026-01-01'),
                makeEncounter('encounter-2', 'patient-1', '2026-02-01'),
                makeEncounter('encounter-3', 'patient-1', '2026-03-01'),
            ];
            const exactHit = makeChunk('chunk-exact', 'encounter-1', { similarity: 0.3 });
            const weakDense = makeChunk('chunk-weak', 'encounter-2', { similarity: 0.47 });
            const strongDense = makeChunk('chunk-strong', 'encounter-3', { similarity: 0.8 });
            harness.vectorLoader.vectorsByPatient.set(
                'patient-1',
                vectorsOf([exactHit, weakDense, strongDense]),
            );
            harness.chunkRepository.lexicalMatches = [matchOf(exactHit, true)];

            const result = await harness.service.searchPatient('marc aurel', patientRequestOf());

            const hitEncounterIds = [
                ...new Set(result.passages.results.map((hit) => hit.provenance.encounterId)),
            ].sort();
            const presentEncounterIds = result.evolution.encounters
                .filter((presence) => presence.isPresent)
                .map((presence) => presence.encounterId)
                .sort();
            expect(hitEncounterIds).toEqual(['encounter-1', 'encounter-3']);
            expect(presentEncounterIds).toEqual(hitEncounterIds);
            expect(result.passages.results.some((hit) => hit.score.isExactMatch)).toBe(true);
        });

        it('answers empty passages and unindexed presences when the patient has no chunk', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [makeEncounter('encounter-1', 'patient-1', '2026-01-01')];

            const result = await harness.service.searchPatient('mere', patientRequestOf());

            expect(harness.vectorLoader.getVectors).toHaveBeenCalledTimes(1);
            expect(harness.chunkRepository.searchLexical).toHaveBeenCalledTimes(1);
            expect((harness.chunkRepository.searchLexical.mock.calls[0]?.[1] as LexicalSearchScope).limit).toBe(1);
            expect(result.passages.results).toEqual([]);
            expect(result.passages.totalPassageCount).toBe(0);
            expect(result.evolution.encounters[0]?.isIndexed).toBe(false);
            expect(result.evolution.indexedEncounterCount).toBe(0);
        });
    });

    describe('getMatchedRanges', () => {
        const matchedWordsOf = (text: string, query: string, languageTag = 'fr'): string[] =>
            TranscriptSearch.getMatchedRanges(text, query, languageTag).map((range) =>
                text.slice(range.start, range.end),
            );

        it('locates the matched words in the original text with their spelling kept', () => {
            const text = 'Son nom, Marc Aurèle, est revenu.';

            expect(matchedWordsOf(text, 'marc aurel')).toEqual(['Marc', 'Aurèle']);
        });

        it('matches the query spelling variants and inflections', () => {
            const text = 'Marc Aurel et Marc Aurèle, puis les marcs.';

            expect(matchedWordsOf(text, 'marc Aurel')).toEqual(['Marc', 'Aurel', 'Marc', 'Aurèle', 'marcs']);
        });

        it('ignores the stop words of the query and of the text', () => {
            const text = 'Il a parlé de Marc Aurèle.';

            expect(matchedWordsOf(text, 'Quand a t il parlé de marc Aurel ?')).toEqual(['parlé', 'Marc', 'Aurèle']);
        });

        it('answers no range when the query holds only stop words', () => {
            expect(TranscriptSearch.getMatchedRanges('Il a parlé de cela.', 'de a il', 'fr')).toEqual([]);
        });

        it('answers no range for an empty text', () => {
            expect(TranscriptSearch.getMatchedRanges('', 'marc aurel', 'fr')).toEqual([]);
        });

        it('hands the character bounds of each matched word', () => {
            const text = 'Son nom, Marc Aurèle, est revenu.';
            const ranges = TranscriptSearch.getMatchedRanges(text, 'aurel', 'fr');

            expect(ranges).toHaveLength(1);
            expect(ranges[0]).toEqual({ end: text.indexOf('Aurèle') + 'Aurèle'.length, start: text.indexOf('Aurèle') });
        });
    });
});
