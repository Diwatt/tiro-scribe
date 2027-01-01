import { TranscriptChunk } from '@/Entity/TranscriptChunk';
import { Float32VectorCodec } from '@/Entity/Value/Float32VectorCodec';
import { TranscriptChunkMatch } from '@/Repository';
import { SearchResult, SearchResultProvenance, SearchResultScore, SearchCandidate } from '@/Retrieval';

const chunkOf = (uuid: string): TranscriptChunk => {
    const embedding = Float32VectorCodec.encode(Float32Array.of(0.5));

    return new TranscriptChunk({
        uuid,
        encounterId: 'encounter-1',
        speakerLabel: 'patient',
        text: `texte ${uuid}`,
        startMs: 1_000,
        endMs: 4_000,
        speechTurnStartIndex: 0,
        speechTurnEndIndex: 0,
        embedding,
        dimension: 1,
        modelName: 'paraphrase-multilingual-minilm-l12-v2',
        modelVersion: '8da4w',
    });
};

describe('SearchCandidate', () => {
    it('is an exact match only when the lexical match says so', () => {
        const chunk = chunkOf('chunk-1');

        expect(new SearchCandidate(chunk, 0.8, new TranscriptChunkMatch(chunk, true)).isExactMatch()).toBe(true);
        expect(new SearchCandidate(chunk, 0.8, new TranscriptChunkMatch(chunk, false)).isExactMatch()).toBe(false);
    });

    it('is never an exact match without any lexical match', () => {
        expect(new SearchCandidate(chunkOf('chunk-1'), 0.8, null).isExactMatch()).toBe(false);
    });

    it('builds the hit from the chunk bounds, the similarity, the exact flag and the fusion score', () => {
        const chunk = chunkOf('chunk-1');

        const hit = new SearchCandidate(chunk, 0.8, new TranscriptChunkMatch(chunk, true)).toSearchResult('patient-1', 0.03);

        expect(hit).toEqual(
            new SearchResult(
                new SearchResultProvenance('chunk-1', 'encounter-1', 1_000, 4_000),
                'patient-1',
                'texte chunk-1',
                'patient',
                new SearchResultScore(true, 0.8, 0.03),
            ),
        );
    });

    it('keeps its chunk and its similarity when it takes a lexical match', () => {
        const chunk = chunkOf('chunk-1');
        const candidate = new SearchCandidate(chunk, 0.8, null);

        const withMatch = candidate.withLexicalMatch(new TranscriptChunkMatch(chunk, true));

        expect(withMatch.chunk).toBe(chunk);
        expect(withMatch.similarity).toBe(0.8);
        expect(withMatch.isExactMatch()).toBe(true);
    });
});
