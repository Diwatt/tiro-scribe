import { Container } from '@/Core/Container';

/**
 * SummaryTextKey - the comparison keys of the summary text: two facts are the
 * same sentence, two themes cover the same words. The stop words are French,
 * the only transcript language the catalogue ships today: an English theme
 * simply keeps its articles.
 */
export class SummaryTextKey {
    /** Combining marks, stripped after the NFD decomposition of an accent. */
    private static readonly DIACRITICS = /[\u0300-\u036f]/g;
    private static readonly SEPARATORS = /[^a-z0-9]+/g;
    private static readonly STOP_WORDS: readonly string[] = [
        'au',
        'aux',
        'avec',
        'ce',
        'ces',
        'cette',
        'dans',
        'de',
        'des',
        'du',
        'en',
        'et',
        'la',
        'le',
        'les',
        'ne',
        'ou',
        'par',
        'pas',
        'pour',
        'que',
        'qui',
        'sa',
        'se',
        'ses',
        'son',
        'sur',
        'un',
        'une',
    ];
    private static readonly MIN_WORD_LENGTH = 3;

    /** Case, spacing and the sentence end never make two summaries of the same
     * sentence; the words themselves are compared as they are written. */
    public static getSentenceKeyOf(text: string): string {
        return text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
    }

    /** The theme key: the significant words of a theme, order-free and
     * accent-free, so "Personne" and "Personne et personne" share one key while
     * "Vie scolaire" keeps its own. */
    public static getThemeKeyOf(theme: string): string {
        const words = theme
            .normalize('NFD')
            .replace(SummaryTextKey.DIACRITICS, '')
            .toLowerCase()
            .split(SummaryTextKey.SEPARATORS)
            .filter(
                (word) =>
                    word.length >= SummaryTextKey.MIN_WORD_LENGTH && !SummaryTextKey.STOP_WORDS.includes(word),
            );

        return [...new Set(words)].sort().join(' ');
    }
}

Container.register(SummaryTextKey, () => new SummaryTextKey());
