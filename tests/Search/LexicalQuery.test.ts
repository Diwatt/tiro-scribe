import { LexicalQuery } from '@/Search';

describe(LexicalQuery, () => {
    it('tokenizes, normalizes and deduplicates the query text', () => {
        const query = LexicalQuery.fromText('Mère, MÈRE !');

        expect(query.tokens).toEqual(['mere']);
    });

    it('drops the grammatical words of a French question', () => {
        const query = LexicalQuery.fromText('Sa mère, et son père !');

        expect(query.tokens).toEqual(['mere', 'pere']);
    });

    it('drops the grammatical words of an English question', () => {
        const query = LexicalQuery.fromText('What did you say about sleep?', 'en');

        expect(query.tokens).toEqual(['say', 'sleep']);
    });

    it('keeps every token when the query holds only grammatical words', () => {
        const query = LexicalQuery.fromText('de la le');

        expect(query.tokens).toEqual(['de', 'la', 'le']);
    });

    it('never carries a stop word in its variants', () => {
        const query = LexicalQuery.fromText('sa mere');

        expect(query.variants).toEqual(['mere', 'meres']);
    });

    it('drops tokens shorter than two characters', () => {
        expect(LexicalQuery.fromText('a b c').isEmpty()).toBe(true);
        expect(LexicalQuery.fromText('ab').tokens).toEqual(['ab']);
    });

    it('answers not empty for a query with tokens', () => {
        expect(LexicalQuery.fromText('bonjour').isEmpty()).toBe(false);
    });

    it('adds the singular and plural forms of long enough tokens', () => {
        const query = new LexicalQuery(['mere', 'enfants', 'chevaux']);

        expect(query.variants).toEqual(['mere', 'meres', 'enfants', 'enfant', 'chevaux', 'cheval']);
    });

    it('keeps short tokens literal without inflection', () => {
        const query = new LexicalQuery(['le', 'sa']);

        expect(query.variants).toEqual(['le', 'sa']);
    });

    it('adds English singular and plural forms for an en tag', () => {
        expect(new LexicalQuery(['children'], 'en').containsToken('child')).toBe(true);
        expect(new LexicalQuery(['person'], 'en').containsToken('people')).toBe(true);
    });

    it('adds Spanish singular and plural forms for an es tag', () => {
        expect(new LexicalQuery(['corazones'], 'es').containsToken('corazon')).toBe(true);
        expect(new LexicalQuery(['corazon'], 'es').containsToken('corazones')).toBe(true);
    });

    it('deduplicates the phonetic codes of the query', () => {
        const query = new LexicalQuery(['mere', 'maire']);

        expect(query.phoneticCodes).toHaveLength(1);
    });

    it('omits an empty phonetic code', () => {
        const query = new LexicalQuery(['']);

        expect(query.phoneticCodes).toEqual([]);
    });

    it('contains the exact token of the query', () => {
        const query = new LexicalQuery(['mere']);

        expect(query.containsToken('mere')).toBe(true);
    });

    it('contains the plural form of a singular query token', () => {
        const query = new LexicalQuery(['mere']);

        expect(query.containsToken('meres')).toBe(true);
    });

    it('contains the singular form of a plural query token', () => {
        const query = new LexicalQuery(['insomnies']);

        expect(query.containsToken('insomnie')).toBe(true);
    });

    it('contains the singular form of an irregular plural', () => {
        const query = new LexicalQuery(['chevaux']);

        expect(query.containsToken('cheval')).toBe(true);
    });

    it('does not contain an unrelated token', () => {
        const query = new LexicalQuery(['mere']);

        expect(query.containsToken('maire')).toBe(false);
    });

    it('does not match a longer word sharing a prefix', () => {
        const query = new LexicalQuery(['dormir']);

        expect(query.containsToken('dormiront')).toBe(false);
    });
});
