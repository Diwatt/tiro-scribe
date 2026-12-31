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
import { EvolutionSearchRequest, TranscriptSearch, TranscriptSearchRequest } from '@/Retrieval';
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
    public chunks: TranscriptChunk[] = [];
    public lexicalMatches: TranscriptChunkMatch[] = [];
    public readonly findByFilter = jest.fn(async (): Promise<TranscriptChunk[]> => this.chunks);
    public readonly findByEncounter = jest.fn(async (encounterId: string): Promise<TranscriptChunk[]> =>
        this.chunks.filter((chunk) => chunk.getEncounterId() === encounterId),
    );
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
    public readonly findByUuids = jest.fn(async (encounterIds: readonly string[]): Promise<Encounter[]> =>
        this.encounters.filter((encounter) => encounterIds.includes(encounter.getUuid())),
    );
    public readonly findOne = jest.fn(
        async (where: { uuid: string }): Promise<Encounter | null> =>
            this.encounters.find((encounter) => encounter.getUuid() === where.uuid) ?? null,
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
        makeLogger(),
    );

    return { chunkRepository, encounterRepository, embedder, service, vectorLoader };
};

const vectorsOf = (chunks: readonly TranscriptChunk[]): ChunkVector[] =>
    chunks.map((chunk) => new ChunkVector(chunk, chunk.getEmbedding()));

describe(TranscriptSearch, () => {
    describe('searchTopK', () => {
        it('merges the dense and lexical rankings with RRF and carries the hit provenance', async () => {
            const harness = makeHarness();
            const firstPatient = makeEncounter('encounter-1', 'patient-1', '2026-01-01');
            const secondPatient = makeEncounter('encounter-2', 'patient-2', '2026-01-02');
            harness.encounterRepository.encounters = [firstPatient, secondPatient];
            const denseLeader = makeChunk('chunk-a', 'encounter-1', { similarity: 1, startMs: 10, endMs: 900 });
            const lexicalLeader = makeChunk('chunk-b', 'encounter-2', { similarity: 0.8 });
            const fusedOnly = makeChunk('chunk-c', 'encounter-1', { similarity: 0.2 });
            harness.chunkRepository.chunks = [denseLeader, lexicalLeader, fusedOnly];
            harness.chunkRepository.lexicalMatches = [matchOf(lexicalLeader, true), matchOf(fusedOnly, false)];

            const result = await harness.service.searchTopK('mere', new TranscriptSearchRequest(5));

            expect(harness.chunkRepository.findByFilter).toHaveBeenCalledTimes(1);
            expect(result.hits.map((hit) => hit.chunkId)).toEqual(['chunk-b', 'chunk-c', 'chunk-a']);
            const lexicalHit = result.hits[0] as (typeof result.hits)[number];
            expect(lexicalHit.encounterId).toBe('encounter-2');
            expect(lexicalHit.patientId).toBe('patient-2');
            expect(lexicalHit.isExactMatch).toBe(true);
            expect(lexicalHit.denseSimilarity).toBeCloseTo(0.8, 6);
            expect(lexicalHit.rrfScore).toBeCloseTo(1 / 61 + 1 / 62, 10);
            const fusedHit = result.hits[1] as (typeof result.hits)[number];
            expect(fusedHit.isExactMatch).toBe(false);
            expect(fusedHit.rrfScore).toBeCloseTo(1 / 63 + 1 / 62, 10);
            const denseOnlyHit = result.hits[2] as (typeof result.hits)[number];
            expect(denseOnlyHit.isExactMatch).toBe(false);
            expect(denseOnlyHit.rrfScore).toBeCloseTo(1 / 61, 10);
            expect(denseOnlyHit.startMs).toBe(10);
            expect(denseOnlyHit.endMs).toBe(900);
            expect(denseOnlyHit.text).toBe('texte chunk-a');
            expect(denseOnlyHit.speakerLabel).toBe('patient');
            expect(result.totalPassageCount).toBe(3);
            expect(result.totalEncounterCount).toBe(2);
        });

        it('searches every patient by default and narrows on patientId when given', async () => {
            const harness = makeHarness();
            const firstPatient = makeEncounter('encounter-1', 'patient-1', '2026-01-01');
            const secondPatient = makeEncounter('encounter-2', 'patient-2', '2026-01-02');
            harness.encounterRepository.encounters = [firstPatient, secondPatient];
            const firstChunk = makeChunk('chunk-first', 'encounter-1', { similarity: 0.9 });
            const secondChunk = makeChunk('chunk-second', 'encounter-2', { similarity: 0.5 });
            harness.chunkRepository.chunks = [firstChunk, secondChunk];
            harness.vectorLoader.vectorsByPatient.set('patient-1', vectorsOf([firstChunk]));

            const allPatients = await harness.service.searchTopK('mere', new TranscriptSearchRequest(5));
            expect(allPatients.hits.map((hit) => hit.chunkId)).toEqual(['chunk-first', 'chunk-second']);
            expect(harness.vectorLoader.getVectors).not.toHaveBeenCalled();
            expect(harness.chunkRepository.searchLexical.mock.calls[0]?.[1]?.patientId).toBeNull();

            harness.chunkRepository.findByFilter.mockClear();
            harness.chunkRepository.searchLexical.mockClear();
            const onePatient = await harness.service.searchTopK(
                'mere',
                new TranscriptSearchRequest(5, 'patient-1'),
            );
            expect(harness.vectorLoader.getVectors).toHaveBeenCalledWith('patient-1');
            expect(harness.chunkRepository.findByFilter).not.toHaveBeenCalled();
            expect(onePatient.hits.map((hit) => hit.chunkId)).toEqual(['chunk-first']);
            expect(onePatient.hits[0]?.patientId).toBe('patient-1');
            expect(harness.chunkRepository.searchLexical.mock.calls[0]?.[1]?.patientId).toBe('patient-1');
        });

        it('keeps the speaker filter optional on both paths', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [makeEncounter('encounter-1', 'patient-1', '2026-01-01')];
            const patientChunk = makeChunk('chunk-patient', 'encounter-1', {
                similarity: 0.5,
                speakerLabel: 'patient',
            });
            const therapistChunk = makeChunk('chunk-therapist', 'encounter-1', {
                similarity: 0.9,
                speakerLabel: 'therapist',
            });
            harness.chunkRepository.chunks = [patientChunk, therapistChunk];

            const everySpeaker = await harness.service.searchTopK('mere', new TranscriptSearchRequest(5));
            expect(everySpeaker.hits.map((hit) => hit.chunkId)).toEqual(['chunk-therapist', 'chunk-patient']);
            expect(harness.chunkRepository.searchLexical.mock.calls[0]?.[1]?.speakerLabel).toBeNull();

            harness.chunkRepository.searchLexical.mockClear();
            const patientsOnly = await harness.service.searchTopK(
                'mere',
                new TranscriptSearchRequest(5, null, null, 'patient'),
            );
            expect(patientsOnly.hits.map((hit) => hit.chunkId)).toEqual(['chunk-patient']);
            expect(harness.chunkRepository.searchLexical.mock.calls[0]?.[1]?.speakerLabel).toBe('patient');
        });

        it('flags exact, phonetic and semantic-only hits distinctly', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [makeEncounter('encounter-1', 'patient-1', '2026-01-01')];
            const exactChunk = makeChunk('chunk-exact', 'encounter-1', { similarity: 0.6 });
            const phoneticChunk = makeChunk('chunk-phonetic', 'encounter-1', { similarity: 0.5 });
            const semanticChunk = makeChunk('chunk-semantic', 'encounter-1', { similarity: 0.9 });
            harness.chunkRepository.chunks = [exactChunk, phoneticChunk, semanticChunk];
            harness.chunkRepository.lexicalMatches = [
                matchOf(phoneticChunk, false),
                matchOf(exactChunk, true),
            ];

            const result = await harness.service.searchTopK('mere', new TranscriptSearchRequest(5));
            const hitsByChunkId = new Map(result.hits.map((hit) => [hit.chunkId, hit]));

            expect(hitsByChunkId.get('chunk-exact')?.isExactMatch).toBe(true);
            expect(hitsByChunkId.get('chunk-phonetic')?.isExactMatch).toBe(false);
            expect(hitsByChunkId.get('chunk-semantic')?.isExactMatch).toBe(false);
            expect(hitsByChunkId.get('chunk-semantic')?.denseSimilarity).toBeCloseTo(0.9, 6);
        });

        it('caps the fused hits at topK while counting the whole searched scope', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [makeEncounter('encounter-1', 'patient-1', '2026-01-01')];
            harness.chunkRepository.chunks = [
                makeChunk('chunk-a', 'encounter-1', { similarity: 0.9 }),
                makeChunk('chunk-b', 'encounter-1', { similarity: 0.8 }),
                makeChunk('chunk-c', 'encounter-1', { similarity: 0.7 }),
            ];

            const result = await harness.service.searchTopK('mere', new TranscriptSearchRequest(2));

            expect(result.hits).toHaveLength(2);
            expect(result.totalPassageCount).toBe(3);
            expect(result.totalEncounterCount).toBe(1);
        });

        it('drops the dense tail below the similarity floor when no lexical term matched it', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [makeEncounter('encounter-1', 'patient-1', '2026-01-01')];
            harness.chunkRepository.chunks = [
                makeChunk('chunk-close', 'encounter-1', { similarity: 0.9 }),
                makeChunk('chunk-far', 'encounter-1', { similarity: TranscriptSearch.MIN_DENSE_SIMILARITY - 0.01 }),
            ];

            const result = await harness.service.searchTopK('mere', new TranscriptSearchRequest());

            expect(result.hits.map((hit) => hit.chunkId)).toEqual(['chunk-close']);
        });

        it('keeps a lexically matched chunk below the dense floor', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [makeEncounter('encounter-1', 'patient-1', '2026-01-01')];
            const lexicalOnly = makeChunk('chunk-lexical', 'encounter-1', { similarity: 0.1 });
            harness.chunkRepository.chunks = [
                makeChunk('chunk-close', 'encounter-1', { similarity: 0.9 }),
                lexicalOnly,
            ];
            harness.chunkRepository.lexicalMatches = [matchOf(lexicalOnly, true)];

            const result = await harness.service.searchTopK('mere', new TranscriptSearchRequest());

            expect(result.hits.map((hit) => hit.chunkId).sort()).toEqual(['chunk-close', 'chunk-lexical']);
        });

        it('returns only the passages of the encounter that matched instead of filling the top-k', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [
                makeEncounter('encounter-1', 'patient-1', '2026-01-01'),
                makeEncounter('encounter-2', 'patient-1', '2026-01-02'),
            ];
            const lexicalMatch = makeChunk('chunk-marc', 'encounter-1', { similarity: 0.2 });
            harness.chunkRepository.chunks = [
                lexicalMatch,
                makeChunk('chunk-noise-1', 'encounter-2', { similarity: 0.3 }),
                makeChunk('chunk-noise-2', 'encounter-2', { similarity: 0.25 }),
                makeChunk('chunk-noise-3', 'encounter-2', { similarity: 0.15 }),
            ];
            harness.chunkRepository.lexicalMatches = [matchOf(lexicalMatch, true)];

            const result = await harness.service.searchTopK('marc aurele', new TranscriptSearchRequest());

            expect(result.hits).toHaveLength(1);
            expect(result.hits[0]?.encounterId).toBe('encounter-1');
            expect(result.hits[0]?.isExactMatch).toBe(true);
        });

        it('narrows the scope to encounterIds when given', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [
                makeEncounter('encounter-1', 'patient-1', '2026-01-01'),
                makeEncounter('encounter-2', 'patient-1', '2026-01-02'),
            ];
            const firstChunk = makeChunk('chunk-first', 'encounter-1', { similarity: 0.9 });
            const secondChunk = makeChunk('chunk-second', 'encounter-2', { similarity: 0.5 });
            harness.chunkRepository.chunks = [firstChunk, secondChunk];

            const result = await harness.service.searchTopK(
                'mere',
                new TranscriptSearchRequest(5, null, ['encounter-1']),
            );

            expect(result.hits.map((hit) => hit.chunkId)).toEqual(['chunk-first']);
            expect(harness.chunkRepository.searchLexical.mock.calls[0]?.[1]?.encounterIds).toEqual(['encounter-1']);
        });

        it('wires the language tag from the options, the single encounter or the French default', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [
                makeEncounter('encounter-1', 'patient-1', '2026-01-01', 'en'),
                makeEncounter('encounter-2', 'patient-1', '2026-01-02', 'de'),
            ];
            harness.chunkRepository.chunks = [makeChunk('chunk-a', 'encounter-1', { similarity: 0.9 })];

            await harness.service.searchTopK(
                'mere',
                new TranscriptSearchRequest(5, null, null, null, 'en'),
            );
            expect(harness.chunkRepository.searchLexical.mock.calls[0]?.[1]?.languageTag).toBe('en');

            harness.chunkRepository.searchLexical.mockClear();
            await harness.service.searchTopK(
                'mere',
                new TranscriptSearchRequest(5, null, ['encounter-1']),
            );
            expect(harness.chunkRepository.searchLexical.mock.calls[0]?.[1]?.languageTag).toBe('en');

            harness.chunkRepository.searchLexical.mockClear();
            await harness.service.searchTopK('mere', new TranscriptSearchRequest(5));
            expect(harness.chunkRepository.searchLexical.mock.calls[0]?.[1]?.languageTag).toBe('fr');
        });
    });

    describe('searchEvolution', () => {
        it('lists every encounter chronologically with absent ones explicit and indexed counters', async () => {
            const harness = makeHarness();
            const firstEncounter = makeEncounter('encounter-1', 'patient-1', '2026-01-01');
            const secondEncounter = makeEncounter('encounter-2', 'patient-1', '2026-01-02');
            const thirdEncounter = makeEncounter('encounter-3', 'patient-1', '2026-01-03');
            harness.encounterRepository.encounters = [thirdEncounter, secondEncounter, firstEncounter];
            const absentChunk = makeChunk('chunk-absent', 'encounter-1', { similarity: 0.1 });
            const bestChunk = makeChunk('chunk-best', 'encounter-2', { similarity: 0.8, startMs: 100 });
            const otherChunk = makeChunk('chunk-other', 'encounter-2', { similarity: 0.6, startMs: 2_000 });
            harness.vectorLoader.vectorsByPatient.set(
                'patient-1',
                vectorsOf([absentChunk, bestChunk, otherChunk]),
            );

            const result = await harness.service.searchEvolution('mere', new EvolutionSearchRequest('patient-1'));

            expect(harness.chunkRepository.searchLexical).not.toHaveBeenCalled();
            expect(result.encounters.map((presence) => presence.encounterId)).toEqual([
                'encounter-1',
                'encounter-2',
                'encounter-3',
            ]);
            const first = result.encounters[0];
            expect(first?.isIndexed).toBe(true);
            expect(first?.isPresent).toBe(false);
            expect(first?.bestHit).toBeNull();
            expect(first?.maxDenseSimilarity).toBeCloseTo(0.1, 6);
            expect(first?.nbPassagesAboveThreshold).toBe(0);
            const second = result.encounters[1];
            expect(second?.isIndexed).toBe(true);
            expect(second?.isPresent).toBe(true);
            expect(second?.maxDenseSimilarity).toBeCloseTo(0.8, 6);
            expect(second?.nbPassagesAboveThreshold).toBe(2);
            expect(second?.bestHit?.chunkId).toBe('chunk-best');
            expect(second?.bestHit?.patientId).toBe('patient-1');
            expect(second?.bestHit?.denseSimilarity).toBeCloseTo(0.8, 6);
            expect(second?.bestHit?.rrfScore).toBeNull();
            expect(second?.bestHit?.isExactMatch).toBe(false);
            expect(second?.bestHit?.startMs).toBe(100);
            const third = result.encounters[2];
            expect(third?.isIndexed).toBe(false);
            expect(third?.isPresent).toBe(false);
            expect(third?.bestHit).toBeNull();
            expect(third?.maxDenseSimilarity).toBe(0);
            expect(third?.nbPassagesAboveThreshold).toBe(0);
            expect(result.indexedEncounterCount).toBe(2);
            expect(result.totalEncounterCount).toBe(3);
        });

        it('applies the 0.42 default threshold on the dense cosine alone', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [
                makeEncounter('encounter-present', 'patient-1', '2026-01-01'),
                makeEncounter('encounter-absent', 'patient-1', '2026-01-02'),
            ];
            harness.vectorLoader.vectorsByPatient.set(
                'patient-1',
                vectorsOf([
                    makeChunk('chunk-present', 'encounter-present', { similarity: 0.5 }),
                    makeChunk('chunk-absent', 'encounter-absent', { similarity: 0.4 }),
                ]),
            );

            const result = await harness.service.searchEvolution('mere', new EvolutionSearchRequest('patient-1'));

            expect(EvolutionSearchRequest.DEFAULT_MIN_SIMILARITY).toBe(0.42);
            expect(result.encounters[0]?.isPresent).toBe(true);
            expect(result.encounters[1]?.isPresent).toBe(false);
        });

        it('honors a custom minSimilarity threshold', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [makeEncounter('encounter-1', 'patient-1', '2026-01-01')];
            harness.vectorLoader.vectorsByPatient.set(
                'patient-1',
                vectorsOf([makeChunk('chunk-1', 'encounter-1', { similarity: 0.8 })]),
            );

            const result = await harness.service.searchEvolution(
                'mere',
                new EvolutionSearchRequest('patient-1', null, 0.85),
            );

            expect(result.encounters[0]?.isPresent).toBe(false);
            expect(result.encounters[0]?.bestHit).toBeNull();
            expect(result.encounters[0]?.nbPassagesAboveThreshold).toBe(0);
        });

        it('filters the evolution passages by speakerLabel when given', async () => {
            const harness = makeHarness();
            harness.encounterRepository.encounters = [makeEncounter('encounter-1', 'patient-1', '2026-01-01')];
            harness.vectorLoader.vectorsByPatient.set(
                'patient-1',
                vectorsOf([
                    makeChunk('chunk-therapist', 'encounter-1', { similarity: 0.9, speakerLabel: 'therapist' }),
                    makeChunk('chunk-patient', 'encounter-1', { similarity: 0.1, speakerLabel: 'patient' }),
                ]),
            );

            const everySpeaker = await harness.service.searchEvolution(
                'mere',
                new EvolutionSearchRequest('patient-1'),
            );
            expect(everySpeaker.encounters[0]?.isPresent).toBe(true);
            expect(everySpeaker.encounters[0]?.bestHit?.speakerLabel).toBe('therapist');

            const patientsOnly = await harness.service.searchEvolution(
                'mere',
                new EvolutionSearchRequest('patient-1', 'patient'),
            );
            expect(patientsOnly.encounters[0]?.isPresent).toBe(false);
            expect(patientsOnly.encounters[0]?.isIndexed).toBe(true);
            expect(patientsOnly.encounters[0]?.bestHit).toBeNull();
        });
    });
});
