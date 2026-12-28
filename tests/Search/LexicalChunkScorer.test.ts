import { LexicalChunkScorer, LexicalQuery, LexicalTermOccurrence } from '@/Search';

describe(LexicalChunkScorer, () => {
    const score = (query: LexicalQuery, occurrences: LexicalTermOccurrence[]) =>
        LexicalChunkScorer.score(query, occurrences);

    const scoreOf = (scores: ReturnType<typeof score>, chunkId: string): number =>
        scores.find((candidate) => candidate.chunkId === chunkId)?.score ?? 0;

    it('returns no score without occurrence', () => {
        expect(score(LexicalQuery.fromText('mere'), [])).toEqual([]);
    });

    it('scores an exact token higher than a phonetic-only one', () => {
        const scores = score(LexicalQuery.fromText('mere'), [
            new LexicalTermOccurrence('chunk-exact', 'mere', 1),
            new LexicalTermOccurrence('chunk-phonetic', 'maire', 1),
        ]);

        expect(scoreOf(scores, 'chunk-exact')).toBeGreaterThan(scoreOf(scores, 'chunk-phonetic'));
    });

    it('applies the phonetic weight to a phonetic-only occurrence', () => {
        const scores = score(LexicalQuery.fromText('mere'), [
            new LexicalTermOccurrence('chunk-exact', 'mere', 1),
            new LexicalTermOccurrence('chunk-phonetic', 'maire', 1),
        ]);

        expect(scoreOf(scores, 'chunk-exact')).toBeCloseTo(
            scoreOf(scores, 'chunk-phonetic') / LexicalChunkScorer.PHONETIC_MATCH_WEIGHT,
        );
    });

    it('flags a chunk with an exact token as exact', () => {
        const scores = score(LexicalQuery.fromText('mere'), [new LexicalTermOccurrence('chunk-exact', 'mere', 1)]);

        expect(scores[0]?.hasExactMatch).toBe(true);
    });

    it('flags a phonetic-only chunk as not exact', () => {
        const scores = score(LexicalQuery.fromText('mere'), [
            new LexicalTermOccurrence('chunk-phonetic', 'maire', 1),
        ]);

        expect(scores[0]?.hasExactMatch).toBe(false);
    });

    it('keeps a chunk exact when it also matches a nearby phonetic token', () => {
        const scores = score(LexicalQuery.fromText('mere'), [
            new LexicalTermOccurrence('chunk-mixed', 'mere', 1),
            new LexicalTermOccurrence('chunk-mixed', 'maire', 1),
        ]);

        expect(scores[0]?.hasExactMatch).toBe(true);
    });

    it('weights occurrences by their term count', () => {
        const scores = score(LexicalQuery.fromText('mere'), [
            new LexicalTermOccurrence('chunk-once', 'mere', 1),
            new LexicalTermOccurrence('chunk-thrice', 'mere', 3),
        ]);

        expect(scoreOf(scores, 'chunk-thrice')).toBeCloseTo(scoreOf(scores, 'chunk-once') * 3);
    });

    it('weights a rare token above a common one', () => {
        const scores = score(LexicalQuery.fromText('mere le'), [
            new LexicalTermOccurrence('chunk-rare', 'mere', 1),
            new LexicalTermOccurrence('chunk-common-1', 'le', 1),
            new LexicalTermOccurrence('chunk-common-2', 'le', 1),
            new LexicalTermOccurrence('chunk-common-3', 'le', 1),
        ]);

        expect(scoreOf(scores, 'chunk-rare')).toBeGreaterThan(scoreOf(scores, 'chunk-common-1'));
    });
});
