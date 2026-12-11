/**
 * SummaryTextKey - the comparison keys of the summary text: two facts are the
 * same sentence, two themes cover the same words. It is language-agnostic: no
 * stop-word list, only words shorter than three characters are ignored.
 */
export class SummaryTextKey {
    /** Combining marks, stripped after the NFD decomposition of an accent. */
    private static readonly DIACRITICS = /[\u0300-\u036f]/g;
    private static readonly MIN_WORD_LENGTH = 3;
    private static readonly SENTENCE_END = /[.!?…]+$/;
    private static readonly SEPARATORS = /[^\p{L}\p{N}]+/gu;

    /** Case, spacing and the sentence end never make two summaries of the same
     * sentence; the words themselves are compared as they are written. */
    public static getSentenceKeyOf(text: string): string {
        return text
            .normalize('NFC')
            .toLowerCase()
            .replace(/\s+/g, ' ')
            .trim()
            .replace(SummaryTextKey.SENTENCE_END, '')
            .trim();
    }

    /** The theme key: the significant words of a theme, order-free and
     * accent-free. A theme made only of short words keeps them instead of
     * collapsing to an empty key. */
    public static getThemeKeyOf(theme: string): string {
        const words = SummaryTextKey.getWordsOf(theme);
        const significantWords = words.filter((word) => word.length >= SummaryTextKey.MIN_WORD_LENGTH);
        const keptWords = significantWords.length > 0 ? significantWords : words;

        return [...new Set(keptWords)].sort().join(' ');
    }

    private static getWordsOf(theme: string): string[] {
        return theme
            .normalize('NFD')
            .replace(SummaryTextKey.DIACRITICS, '')
            .toLowerCase()
            .split(SummaryTextKey.SEPARATORS)
            .filter((word) => word !== '');
    }
}
