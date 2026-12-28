import { LexicalMatchRanker, LexicalQuery, LexicalTermOccurrence } from '@/Search';

describe(LexicalMatchRanker, () => {
    const rank = (query: LexicalQuery, occurrences: LexicalTermOccurrence[], limit = 20) =>
        LexicalMatchRanker.rank(query, occurrences, limit);

    it('returns no hit without occurrence', () => {
        expect(rank(LexicalQuery.fromText('mere'), [])).toEqual([]);
    });

    it('ranks an exact match above a phonetic-only match', () => {
        const query = LexicalQuery.fromText('mere');
        const hits = rank(query, [
            new LexicalTermOccurrence('chunk-phonetic', 'maire', 1),
            new LexicalTermOccurrence('chunk-exact', 'mere', 1),
        ]);

        expect(hits.map((hit) => hit.chunkId)).toEqual(['chunk-exact', 'chunk-phonetic']);
    });

    it('flags an exact hit as exact', () => {
        const hits = rank(LexicalQuery.fromText('mere'), [new LexicalTermOccurrence('chunk-exact', 'mere', 1)]);

        expect(hits[0]?.hasExactMatch).toBe(true);
    });

    it('flags a phonetic-only hit as not exact', () => {
        const hits = rank(LexicalQuery.fromText('mere'), [new LexicalTermOccurrence('chunk-phonetic', 'maire', 1)]);

        expect(hits[0]?.hasExactMatch).toBe(false);
    });

    it('keeps an exact hit exact alongside a phonetic match', () => {
        const hits = rank(LexicalQuery.fromText('mere'), [
            new LexicalTermOccurrence('chunk-mixed', 'mere', 1),
            new LexicalTermOccurrence('chunk-mixed', 'maire', 1),
        ]);

        expect(hits[0]?.hasExactMatch).toBe(true);
    });

    it('weights occurrences by their term count', () => {
        const hits = rank(LexicalQuery.fromText('mere'), [
            new LexicalTermOccurrence('chunk-once', 'mere', 1),
            new LexicalTermOccurrence('chunk-thrice', 'mere', 3),
        ]);

        expect(hits.map((hit) => hit.chunkId)).toEqual(['chunk-thrice', 'chunk-once']);
    });

    it('breaks equal scores by chunk id', () => {
        const hits = rank(LexicalQuery.fromText('mere'), [
            new LexicalTermOccurrence('chunk-b', 'mere', 1),
            new LexicalTermOccurrence('chunk-a', 'mere', 1),
        ]);

        expect(hits.map((hit) => hit.chunkId)).toEqual(['chunk-a', 'chunk-b']);
    });

    it('weights rare terms above common words of a full question', () => {
        const query = LexicalQuery.fromText('Est-ce que le patient a parlé de sa maire ?');
        const occurrences: LexicalTermOccurrence[] = [
            new LexicalTermOccurrence('chunk-mere', 'sa', 1),
            new LexicalTermOccurrence('chunk-mere', 'mere', 1),
        ];
        for (let index = 1; index <= 5; index += 1) {
            occurrences.push(
                new LexicalTermOccurrence(`chunk-common-${index}`, 'le', 1),
                new LexicalTermOccurrence(`chunk-common-${index}`, 'de', 1),
                new LexicalTermOccurrence(`chunk-common-${index}`, 'sa', 1),
            );
        }

        const hits = rank(query, occurrences);

        expect(hits[0]?.chunkId).toBe('chunk-mere');
    });

    it('caps the result count at the limit', () => {
        const hits = rank(
            LexicalQuery.fromText('mere'),
            [
                new LexicalTermOccurrence('chunk-a', 'mere', 1),
                new LexicalTermOccurrence('chunk-b', 'mere', 1),
                new LexicalTermOccurrence('chunk-c', 'mere', 1),
            ],
            2,
        );

        expect(hits).toHaveLength(2);
    });
});
