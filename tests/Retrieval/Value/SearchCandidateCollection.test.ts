import { TranscriptChunk } from '@/Entity/TranscriptChunk';
import { Float32VectorCodec } from '@/Entity/Value/Float32VectorCodec';
import { TranscriptChunkMatch } from '@/Repository';
import { SearchCandidateCollection } from '@/Retrieval';
import { ChunkVector } from '@/Service';

const QUERY_VECTOR = Float32Array.of(1);

const chunkOf = (uuid: string, encounterId = 'encounter-1'): TranscriptChunk => {
    const embedding = Float32VectorCodec.encode(Float32Array.of(0));

    return new TranscriptChunk({
        uuid,
        encounterId,
        speakerLabel: 'patient',
        text: `texte ${uuid}`,
        startMs: 0,
        endMs: 1_000,
        speechTurnStartIndex: 0,
        speechTurnEndIndex: 0,
        embedding,
        dimension: 1,
        modelName: 'paraphrase-multilingual-minilm-l12-v2',
        modelVersion: '8da4w',
    });
};

const vectorOf = (uuid: string, similarity: number, encounterId = 'encounter-1'): ChunkVector => {
    const chunk = chunkOf(uuid, encounterId);

    return new ChunkVector(chunk, Float32Array.of(similarity));
};

const matchOf = (uuid: string, hasExactMatch: boolean, encounterId = 'encounter-1'): TranscriptChunkMatch =>
    new TranscriptChunkMatch(chunkOf(uuid, encounterId), hasExactMatch);

describe('SearchCandidateCollection', () => {
    it('indexes vectors and lexical matches by chunk, keeping the dense similarity of a chunk found by both paths', () => {
        const collection = new SearchCandidateCollection(
            QUERY_VECTOR,
            [vectorOf('chunk-1', 0.9)],
            [matchOf('chunk-1', true), matchOf('chunk-2', false)],
        );

        expect(collection.getByChunkId('chunk-1')?.similarity).toBeCloseTo(0.9);
        expect(collection.getByChunkId('chunk-1')?.lexicalMatch?.hasExactMatch).toBe(true);
        expect(collection.getByChunkId('chunk-2')?.similarity).toBe(0);
        expect(collection.getByChunkId('chunk-3')).toBeNull();
    });

    it('counts the chunks and the encounters of the whole searched scope', () => {
        const collection = new SearchCandidateCollection(
            QUERY_VECTOR,
            [vectorOf('chunk-1', 0.9), vectorOf('chunk-2', 0.8, 'encounter-2')],
            [matchOf('chunk-3', true, 'encounter-2')],
        );

        expect(collection.getNbChunks()).toBe(3);
        expect(collection.getNbEncounters()).toBe(2);
    });

    it('ranks the dense candidates by similarity, ties by chunk id, lexical-only chunks left out', () => {
        const collection = new SearchCandidateCollection(
            QUERY_VECTOR,
            [vectorOf('chunk-b', 0.5), vectorOf('chunk-a', 0.5), vectorOf('chunk-top', 0.9)],
            [matchOf('chunk-lexical', true)],
        );

        expect(collection.getDenseRanking(10)).toEqual(['chunk-top', 'chunk-a', 'chunk-b']);
        expect(collection.getDenseRanking(2)).toEqual(['chunk-top', 'chunk-a']);
    });

    it('keeps the lexical ranking in the order the repository returned', () => {
        const collection = new SearchCandidateCollection(QUERY_VECTOR, [], [
            matchOf('chunk-2', true),
            matchOf('chunk-1', false),
        ]);

        expect(collection.getLexicalRanking()).toEqual(['chunk-2', 'chunk-1']);
    });

    it('keeps an exact match whatever its similarity', () => {
        const collection = new SearchCandidateCollection(
            QUERY_VECTOR,
            [vectorOf('chunk-1', 0.1)],
            [matchOf('chunk-1', true), matchOf('chunk-2', true)],
        );

        expect(collection.getRelevantCandidate('chunk-1')?.chunk.getUuid()).toBe('chunk-1');
        expect(collection.getRelevantCandidate('chunk-2')?.chunk.getUuid()).toBe('chunk-2');
    });

    it('keeps a phonetic match below the floor when no exact word answered', () => {
        const collection = new SearchCandidateCollection(
            QUERY_VECTOR,
            [vectorOf('chunk-1', 0.1)],
            [matchOf('chunk-1', false)],
        );

        expect(collection.getRelevantCandidate('chunk-1')?.chunk.getUuid()).toBe('chunk-1');
    });

    it('drops a phonetic match below the strong floor beside an exact word', () => {
        const collection = new SearchCandidateCollection(
            QUERY_VECTOR,
            [vectorOf('chunk-1', 0.5), vectorOf('chunk-2', 0.6)],
            [matchOf('chunk-exact', true), matchOf('chunk-1', false), matchOf('chunk-2', false)],
        );

        expect(collection.getRelevantCandidate('chunk-1')).toBeNull();
        expect(collection.getRelevantCandidate('chunk-2')?.chunk.getUuid()).toBe('chunk-2');
    });

    it('applies the 0.42 tight floor without exact words and the 0.55 floor beside them', () => {
        const tight = new SearchCandidateCollection(
            QUERY_VECTOR,
            [vectorOf('chunk-1', SearchCandidateCollection.MIN_DENSE_SIMILARITY - 0.01)],
            [],
        );
        const strong = new SearchCandidateCollection(
            QUERY_VECTOR,
            [vectorOf('chunk-1', SearchCandidateCollection.EXACT_MATCH_MIN_DENSE_SIMILARITY - 0.01)],
            [matchOf('chunk-exact', true)],
        );

        expect(tight.getRelevantCandidate('chunk-1')).toBeNull();
        expect(strong.getRelevantCandidate('chunk-1')).toBeNull();
    });

    it('answers null for an unknown chunk', () => {
        expect(new SearchCandidateCollection(QUERY_VECTOR, [], []).getRelevantCandidate('chunk-1')).toBeNull();
    });

    it('lists the relevant passages of an encounter, exact words first, then by similarity', () => {
        const collection = new SearchCandidateCollection(
            QUERY_VECTOR,
            [vectorOf('chunk-dense', 0.9), vectorOf('chunk-weak', 0.2), vectorOf('chunk-exact', 0.4)],
            [matchOf('chunk-exact', true), matchOf('chunk-weak', false)],
        );

        expect(collection.getRelevantIn('encounter-1').map((candidate) => candidate.chunk.getUuid())).toEqual([
            'chunk-exact',
            'chunk-dense',
        ]);
    });

    it('answers no passage for an encounter without any candidate', () => {
        const collection = new SearchCandidateCollection(QUERY_VECTOR, [vectorOf('chunk-1', 0.9)], []);

        expect(collection.getRelevantIn('encounter-2')).toEqual([]);
    });
});
