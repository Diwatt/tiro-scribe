import { Database } from '@/Database/Database';
import { TranscriptChunk } from '@/Entity/TranscriptChunk';
import { Float32VectorCodec } from '@/Entity/Value/Float32VectorCodec';
import type { TranscriptChunkRepository } from '@/Repository/TranscriptChunkRepository';
import { PatientChunkVectorLoader } from '@/Service/PatientChunkVectorLoader';
import { ChunkVector } from '@/Service/Value/ChunkVector';

jest.mock('@/Core/Container', () => ({
    Container: {
        get: jest.fn(() => undefined),
        register: jest.fn(),
    },
}));

const makeChunk = (uuid: string, embedding: Float32Array): TranscriptChunk =>
    new TranscriptChunk({
        uuid,
        encounterId: 'encounter-1',
        speakerLabel: 'T',
        text: 'bonjour',
        startMs: 0,
        endMs: 900,
        speechTurnStartIndex: 0,
        speechTurnEndIndex: 0,
        embedding: Float32VectorCodec.encode(embedding),
        dimension: embedding.length,
        modelName: 'paraphrase-multilingual-minilm-l12-v2',
        modelVersion: '8da4w',
    });

const makeCache = () => {
    const chunksByPatient = new Map<string, TranscriptChunk[]>();
    const listeners: Array<() => void> = [];
    const repository = {
        findByPatient: jest.fn(async (patientId: string) => chunksByPatient.get(patientId) ?? []),
        onChunksChanged: jest.fn((listener: () => void) => {
            listeners.push(listener);

            return () => {
                listeners.splice(listeners.indexOf(listener), 1);
            };
        }),
    };

    return {
        cache: new PatientChunkVectorLoader(repository as unknown as TranscriptChunkRepository),
        chunksByPatient,
        listeners,
        repository,
    };
};

describe(PatientChunkVectorLoader, () => {
    it('loads a patient vectors once and serves the next call from the cache', async () => {
        const { cache, chunksByPatient, repository } = makeCache();
        chunksByPatient.set('patient-1', [makeChunk('chunk-1', Float32Array.of(1, 0))]);

        const first = await cache.getVectorsOf('patient-1');
        const second = await cache.getVectorsOf('patient-1');

        expect(repository.findByPatient).toHaveBeenCalledTimes(1);
        expect(first).toBe(second);
        expect(first).toHaveLength(1);
        expect(Array.from(first[0]?.vector ?? [])).toEqual([1, 0]);
    });

    it('keeps one cache entry per patient', async () => {
        const { cache, chunksByPatient, repository } = makeCache();
        chunksByPatient.set('patient-1', [makeChunk('chunk-1', Float32Array.of(1, 0))]);
        chunksByPatient.set('patient-2', [makeChunk('chunk-2', Float32Array.of(0, 1))]);

        const firstPatient = await cache.getVectorsOf('patient-1');
        const secondPatient = await cache.getVectorsOf('patient-2');

        expect(repository.findByPatient).toHaveBeenCalledTimes(2);
        expect(firstPatient[0]?.chunk.getUuid()).toBe('chunk-1');
        expect(secondPatient[0]?.chunk.getUuid()).toBe('chunk-2');
    });

    it('subscribes to the repository chunk-change announcement', () => {
        const { repository } = makeCache();

        expect(repository.onChunksChanged).toHaveBeenCalledTimes(1);
    });

    it('drops its entries when the repository announces a chunk change', async () => {
        const { cache, chunksByPatient, listeners, repository } = makeCache();
        chunksByPatient.set('patient-1', [makeChunk('chunk-1', Float32Array.of(1, 0))]);
        await cache.getVectorsOf('patient-1');

        chunksByPatient.set('patient-1', [
            makeChunk('chunk-1', Float32Array.of(1, 0)),
            makeChunk('chunk-2', Float32Array.of(0, 1)),
        ]);
        listeners.forEach((listener) => listener());
        const reloaded = await cache.getVectorsOf('patient-1');

        expect(repository.findByPatient).toHaveBeenCalledTimes(2);
        expect(reloaded).toHaveLength(2);
    });

    it('drops its entries when the database closes', async () => {
        const { cache, chunksByPatient, repository } = makeCache();
        chunksByPatient.set('patient-1', [makeChunk('chunk-1', Float32Array.of(1, 0))]);
        await cache.getVectorsOf('patient-1');

        await Database.close();
        await cache.getVectorsOf('patient-1');

        expect(repository.findByPatient).toHaveBeenCalledTimes(2);
    });

    it('drops every cached patient on clear', async () => {
        const { cache, chunksByPatient, repository } = makeCache();
        chunksByPatient.set('patient-1', [makeChunk('chunk-1', Float32Array.of(1, 0))]);
        await cache.getVectorsOf('patient-1');

        cache.clear();
        await cache.getVectorsOf('patient-1');

        expect(repository.findByPatient).toHaveBeenCalledTimes(2);
    });

    it('answers an empty list for a patient without chunks', async () => {
        const { cache } = makeCache();

        expect(await cache.getVectorsOf('unknown-patient')).toEqual([]);
    });
});

describe(ChunkVector, () => {
    it('answers the dot product as cosine for L2-normalized vectors', () => {
        const chunk = makeChunk('chunk-1', Float32Array.of(Math.SQRT1_2, Math.SQRT1_2));
        const vector = new ChunkVector(chunk, chunk.getEmbedding());

        expect(vector.getSimilarityTo(Float32Array.of(Math.SQRT1_2, Math.SQRT1_2))).toBeCloseTo(1, 6);
        expect(vector.getSimilarityTo(Float32Array.of(Math.SQRT1_2, -Math.SQRT1_2))).toBeCloseTo(0, 6);
    });
});
