import { LexicalDocumentFrequency, LexicalTermOccurrence } from '@/Search';

describe(LexicalDocumentFrequency, () => {
    it('gives a rare token a higher inverse document frequency than a ubiquitous one', () => {
        const frequency = new LexicalDocumentFrequency([
            new LexicalTermOccurrence('chunk-a', 'mere', 1),
            new LexicalTermOccurrence('chunk-b', 'le', 1),
            new LexicalTermOccurrence('chunk-c', 'le', 1),
            new LexicalTermOccurrence('chunk-d', 'le', 1),
        ]);

        expect(frequency.getInverseDocumentFrequency('mere')).toBeGreaterThan(
            frequency.getInverseDocumentFrequency('le'),
        );
    });

    it('treats a token absent from the occurrences as the rarest one', () => {
        const frequency = new LexicalDocumentFrequency([new LexicalTermOccurrence('chunk-a', 'mere', 1)]);

        expect(frequency.getInverseDocumentFrequency('inconnu')).toBeGreaterThan(
            frequency.getInverseDocumentFrequency('mere'),
        );
    });

    it('answers a finite positive frequency for an empty corpus', () => {
        const frequency = new LexicalDocumentFrequency([]);

        expect(frequency.getInverseDocumentFrequency('mere')).toBeGreaterThan(0);
    });
});
