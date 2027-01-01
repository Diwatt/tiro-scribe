import { AnswerParser } from '@/ViewModel/PatientSearch/Synthesis/AnswerParser';

const parser = new AnswerParser();

describe('AnswerParser', () => {
    it('reads one sourced sentence per line', () => {
        const sentences = parser.parse('[1] Le patient a parlé de son sommeil.\n[2] Il a reparlé de son travail.');

        expect(sentences.map((sentence) => [sentence.sourceNumber, sentence.text])).toEqual([
            [1, 'Le patient a parlé de son sommeil.'],
            [2, 'Il a reparlé de son travail.'],
        ]);
    });

    it('drops a line without a source number', () => {
        expect(parser.parse('Voici la synthèse :\n[1] Le patient a parlé de son sommeil.')).toHaveLength(1);
        expect(parser.parse('Une phrase sans numéro.')).toEqual([]);
    });

    it('drops a source number that is not a positive integer', () => {
        expect(parser.parse('[0] Zéro.\n[a] Lettre.\n[] Vide.')).toEqual([]);
        expect(parser.parse('[1.5] Demi.')).toEqual([]);
    });

    it('strips the quotation marks around a sentence', () => {
        expect(parser.parse('[1] « Le patient a parlé. »')[0]?.text).toBe('Le patient a parlé.');
        expect(parser.parse('[1] "Le patient a parlé."')[0]?.text).toBe('Le patient a parlé.');
    });

    it('keeps the first three sentences only', () => {
        const sentences = parser.parse('[1] Un.\n[2] Deux.\n[3] Trois.\n[4] Quatre.');

        expect(sentences).toHaveLength(AnswerParser.MAX_SENTENCES);
        expect(sentences.map((sentence) => sentence.text)).toEqual(['Un.', 'Deux.', 'Trois.']);
    });

    it('answers no sentence for an empty reply', () => {
        expect(parser.parse('')).toEqual([]);
    });
});
