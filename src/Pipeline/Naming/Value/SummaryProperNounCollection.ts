import { Segmenter } from '@formatjs/intl-segmenter';

/**
 * SummaryProperNounCollection - the words a summary capitalizes away from a
 * sentence start: the proper nouns a small model still writes, and the one
 * identity clue a plain-text summary keeps.
 */
export class SummaryProperNounCollection {
    public static fromSummary(summaryText: string, languageTag: string): SummaryProperNounCollection {
        const sentenceSegmenter = new Segmenter(languageTag, { granularity: 'sentence' });
        const wordSegmenter = new Segmenter(languageTag, { granularity: 'word' });
        const words = new Set<string>();
        for (const sentence of sentenceSegmenter.segment(summaryText)) {
            const tokens = SummaryProperNounCollection.getWords(sentence.segment, wordSegmenter);
            for (const token of tokens.slice(1)) {
                if (SummaryProperNounCollection.isUppercaseStart(token)) {
                    words.add(token.toLocaleLowerCase());
                }
            }
        }

        return new SummaryProperNounCollection(words, wordSegmenter);
    }

    private constructor(
        private readonly words: ReadonlySet<string>,
        private readonly wordSegmenter: Segmenter,
    ) {}

    /** True when any candidate word matches a capitalized summary word, case-insensitively. */
    public contains(words: readonly string[]): boolean {
        return words.some((word) =>
            SummaryProperNounCollection.getWords(word, this.wordSegmenter).some((token) =>
                this.words.has(token.toLocaleLowerCase()),
            ),
        );
    }

    private static getWords(text: string, segmenter: Segmenter): string[] {
        const words: string[] = [];
        for (const segment of segmenter.segment(text)) {
            if (segment.isWordLike === true) {
                words.push(segment.segment);
            }
        }

        return words;
    }

    private static isUppercaseStart(word: string): boolean {
        const first = Array.from(word)[0] ?? '';

        return first !== '' && first !== first.toLocaleLowerCase() && first === first.toLocaleUpperCase();
    }
}
