import { PhoneticEncoder } from '@/Search';

describe(PhoneticEncoder, () => {
    it('gives the same code to maire and mère', () => {
        expect(PhoneticEncoder.encode('maire')).toBe(PhoneticEncoder.encode('mère'));
    });

    it('gives the same code to Sandrine and Sandrinne', () => {
        expect(PhoneticEncoder.encode('Sandrine')).toBe(PhoneticEncoder.encode('Sandrinne'));
    });

    it('gives the same code to Bellanger and Bélanger', () => {
        expect(PhoneticEncoder.encode('Bellanger')).toBe(PhoneticEncoder.encode('Bélanger'));
    });

    it('gives the same code to Chloé and Cloé', () => {
        expect(PhoneticEncoder.encode('Chloé')).toBe(PhoneticEncoder.encode('Cloé'));
    });

    it('gives the same code to phare and fare', () => {
        expect(PhoneticEncoder.encode('phare')).toBe(PhoneticEncoder.encode('fare'));
    });

    it('gives the same code to quatre and catre', () => {
        expect(PhoneticEncoder.encode('quatre')).toBe(PhoneticEncoder.encode('catre'));
    });

    it('gives the same code to yves and ives', () => {
        expect(PhoneticEncoder.encode('yves')).toBe(PhoneticEncoder.encode('ives'));
    });

    it('gives the same code to michael and mikael', () => {
        expect(PhoneticEncoder.encode('michael')).toBe(PhoneticEncoder.encode('mikael'));
    });

    it('gives the same code to their and there', () => {
        expect(PhoneticEncoder.encode('their')).toBe(PhoneticEncoder.encode('there'));
    });

    it('keeps the Double Metaphone primary code of the French pairs without custom folding', () => {
        expect(PhoneticEncoder.encode('kilo')).toBe('KL');
        expect(PhoneticEncoder.encode('cilo')).toBe('SL');
        expect(PhoneticEncoder.encode('hugo')).toBe('HK');
        expect(PhoneticEncoder.encode('ugo')).toBe('AK');
    });

    it('stores the primary code of a word with two codes', () => {
        expect(PhoneticEncoder.encode('bellanger')).toBe('PLNKR');
    });

    it('normalizes case, accents and punctuation before encoding', () => {
        expect(PhoneticEncoder.encode('MÈRE!')).toBe('MR');
    });

    it('answers an uppercase alphanumeric code bounded to the column length', () => {
        const code = PhoneticEncoder.encode('schwarzenegger');

        expect(code).toMatch(/^[A-Z0-9]+$/);
        expect(code.length).toBeLessThanOrEqual(PhoneticEncoder.MAX_PHONETIC_CODE_LENGTH);
    });

    it('answers an empty code for an empty or punctuation-only token', () => {
        expect(PhoneticEncoder.encode('')).toBe('');
        expect(PhoneticEncoder.encode('...')).toBe('');
    });

    it('answers an empty code for a digits-only token', () => {
        expect(PhoneticEncoder.encode('2024')).toBe('');
    });
});
