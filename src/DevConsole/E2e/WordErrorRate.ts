import { WordErrorRateMeasure } from './WordErrorRateMeasure';

/**
 * Word error rate between a transcript and its reference, with the text
 * normalization the bench WER applies (tools/bench/text_normalization.py):
 * lowercase, French quotes dropped, apostrophes and dashes unified, punctuation
 * stripped, arabic numbers spelled out in French, whitespace collapsed. The
 * reference unit is the word after normalization.
 */
export class WordErrorRate {
    private static readonly CURLY_QUOTES = ['«', '»', '“', '”', '"'];
    private static readonly APOSTROPHES: readonly [string, string][] = [
        ['’', "'"],
        ['`', "'"],
    ];
    private static readonly DASHES: readonly [string, string][] = [
        ['–', '-'],
        ['—', '-'],
        ['‑', '-'],
    ];
    private static readonly DISALLOWED = /[^a-zà-öø-ÿ0-9' ]/g;
    private static readonly NUMBER = /^\d{1,6}$/;
    private static readonly WHITESPACE = /\s+/g;
    private static readonly UNITS = [
        'zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze',
        'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf',
    ];
    private static readonly TENS = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];

    public static normalizeWords(text: string): readonly string[] {
        const normalized = WordErrorRate.lowerAndStrip(text)
            .split(' ')
            .map((token) =>
                WordErrorRate.NUMBER.test(token) ? WordErrorRate.spellOutFrench(Number.parseInt(token, 10)).split('-').join(' ') : token,
            )
            .join(' ')
            .replace(WordErrorRate.WHITESPACE, ' ')
            .trim();

        return normalized.split(' ').filter((word) => word.length > 0);
    }

    public static measure(referenceWords: readonly string[], candidateWords: readonly string[]): WordErrorRateMeasure {
        const nbReference = referenceWords.length;
        const nbCandidate = candidateWords.length;
        const costs: number[][] = Array.from({ length: nbReference + 1 }, () => new Array<number>(nbCandidate + 1).fill(0));
        for (let row = 0; row <= nbReference; row += 1) {
            costs[row][0] = row;
        }
        for (let column = 0; column <= nbCandidate; column += 1) {
            costs[0][column] = column;
        }
        for (let row = 1; row <= nbReference; row += 1) {
            for (let column = 1; column <= nbCandidate; column += 1) {
                const substitution = costs[row - 1][column - 1] + (referenceWords[row - 1] === candidateWords[column - 1] ? 0 : 1);
                costs[row][column] = Math.min(substitution, costs[row - 1][column] + 1, costs[row][column - 1] + 1);
            }
        }

        return new WordErrorRateMeasure(costs[nbReference][nbCandidate], nbReference);
    }

    private static lowerAndStrip(text: string): string {
        let lowered = text.toLowerCase();
        for (const quote of WordErrorRate.CURLY_QUOTES) {
            lowered = lowered.split(quote).join(' ');
        }
        for (const [source, target] of WordErrorRate.APOSTROPHES) {
            lowered = lowered.split(source).join(target);
        }
        for (const [source, target] of WordErrorRate.DASHES) {
            lowered = lowered.split(source).join(target);
        }

        return lowered.split('-').join(' ').replace(WordErrorRate.DISALLOWED, ' ');
    }

    /** The French cardinal spelling num2words(lang='fr') produces, hyphens
     * included: the caller turns them into word separators afterwards. */
    private static spellOutFrench(value: number): string {
        if (value < 20) {
            return WordErrorRate.UNITS[value];
        }
        if (value < 100) {
            return WordErrorRate.tensToWords(value);
        }

        return WordErrorRate.hundredsToWords(value);
    }

    private static tensToWords(value: number): string {
        const tens = Math.floor(value / 10);
        const unit = value % 10;
        if (tens === 7 || tens === 9) {
            const connector = tens === 7 && unit === 1 ? ' et ' : '-';

            return `${WordErrorRate.TENS[tens]}${connector}${WordErrorRate.UNITS[10 + unit]}`;
        }
        if (unit === 0) {
            return tens === 8 ? 'quatre-vingts' : WordErrorRate.TENS[tens];
        }
        const tail = unit === 1 && tens <= 6 ? ' et un' : `-${WordErrorRate.UNITS[unit]}`;

        return `${WordErrorRate.TENS[tens]}${tail}`;
    }

    private static hundredsToWords(value: number): string {
        if (value >= 1000) {
            const thousands = Math.floor(value / 1000);
            const rest = value % 1000;
            const prefix = thousands === 1 ? 'mille' : `${WordErrorRate.belowOneThousandToWords(thousands)} mille`;

            return rest === 0 ? prefix : `${prefix} ${WordErrorRate.belowOneThousandToWords(rest)}`;
        }
        const hundreds = Math.floor(value / 100);
        const rest = value % 100;
        const prefix = hundreds === 1 ? 'cent' : `${WordErrorRate.UNITS[hundreds]} cents`;
        if (rest === 0) {
            return prefix;
        }
        const followedPrefix = hundreds === 1 ? 'cent' : `${WordErrorRate.UNITS[hundreds]} cent`;

        return `${followedPrefix} ${WordErrorRate.tensToWords(rest)}`;
    }

    private static belowOneThousandToWords(value: number): string {
        return value < 100 ? WordErrorRate.tensToWords(value) : WordErrorRate.hundredsToWords(value);
    }
}
