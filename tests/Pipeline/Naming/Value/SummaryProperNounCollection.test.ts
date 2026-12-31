import { SummaryProperNounCollection } from '@/Pipeline/Naming/Value/SummaryProperNounCollection';

describe(SummaryProperNounCollection, () => {
    it('collects the words a summary capitalizes mid-sentence', () => {
        const properNouns = SummaryProperNounCollection.fromSummary(
            'The patient speaks about Marie and her garden.',
            'en',
        );

        expect(properNouns.contains(['marie'])).toBe(true);
        expect(properNouns.contains(['garden'])).toBe(false);
    });

    it('ignores the first word of each sentence', () => {
        const properNouns = SummaryProperNounCollection.fromSummary('Marie is here. Paris awaits!', 'en');

        expect(properNouns.contains(['marie'])).toBe(false);
        expect(properNouns.contains(['paris'])).toBe(false);
    });

    it('strips punctuation around the summary and candidate words', () => {
        const properNouns = SummaryProperNounCollection.fromSummary(
            'The patient tells about (Marie), and nothing else.',
            'en',
        );

        expect(properNouns.contains(['Marie,'])).toBe(true);
    });

    it('finds proper nouns in every sentence, not only the first', () => {
        const properNouns = SummaryProperNounCollection.fromSummary('First sentence. Then came Sophie at noon.', 'en');

        expect(properNouns.contains(['sophie'])).toBe(true);
    });

    it('keeps accented letters inside the words', () => {
        const properNouns = SummaryProperNounCollection.fromSummary('Le patient voit Élise au parc.', 'fr');

        expect(properNouns.contains(['Élise'])).toBe(true);
    });

    it('collects nothing from an empty summary', () => {
        const properNouns = SummaryProperNounCollection.fromSummary('', 'en');

        expect(properNouns.contains(['marie'])).toBe(false);
    });

    it('answers false when no candidate word matches', () => {
        const properNouns = SummaryProperNounCollection.fromSummary('The patient speaks about Marie.', 'en');

        expect(properNouns.contains(['open', 'door'])).toBe(false);
    });
});
