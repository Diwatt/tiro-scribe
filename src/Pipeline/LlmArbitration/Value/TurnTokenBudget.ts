import type { SpeechTurn } from '@/Entity/SpeechTurn';

/**
 * TurnTokenBudget - the estimated token cost of a transcript's turns, read as a
 * range in constant time. The ratio comes from the locale: English runs about
 * 4 characters per token, French about 3.5, and an unknown language takes the
 * lower one so a prompt is never under-budgeted.
 */
export class TurnTokenBudget {
    public static readonly DEFAULT_CHARS_PER_TOKEN = 3.5;
    public static readonly EN_CHARS_PER_TOKEN = 4;
    public static readonly FR_CHARS_PER_TOKEN = 3.5;

    private readonly prefixTokens: readonly number[];

    public constructor(turns: readonly SpeechTurn[], locale: string) {
        const charsPerToken = TurnTokenBudget.getCharsPerTokenOf(locale);
        const prefixTokens = [0];
        let total = 0;
        for (const turn of turns) {
            total += Math.ceil(turn.text.length / charsPerToken);
            prefixTokens.push(total);
        }

        this.prefixTokens = prefixTokens;
    }

    public static getCharsPerTokenOf(locale: string): number {
        const language = locale.split('-')[0];
        if (language === 'fr') {
            return TurnTokenBudget.FR_CHARS_PER_TOKEN;
        }
        if (language === 'en') {
            return TurnTokenBudget.EN_CHARS_PER_TOKEN;
        }

        return TurnTokenBudget.DEFAULT_CHARS_PER_TOKEN;
    }

    /** The tokens of the turns in [startIndex, endIndex], both ends included. */
    public getTokensOf(startIndex: number, endIndex: number): number {
        return Math.max(0, this.getPrefixOf(endIndex + 1) - this.getPrefixOf(startIndex));
    }

    private getPrefixOf(turnCount: number): number {
        return this.prefixTokens[turnCount] ?? this.prefixTokens[this.prefixTokens.length - 1] ?? 0;
    }
}
