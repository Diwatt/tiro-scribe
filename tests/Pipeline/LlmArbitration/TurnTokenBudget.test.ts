import { SpeechTurn } from '@/Entity/SpeechTurn';
import { TurnTokenBudget } from '@/Pipeline';

const turnsOf = (texts: readonly string[]): SpeechTurn[] =>
    texts.map((text, index) => new SpeechTurn(`t${index}`, 0, 1_000, text, 'patient', 1));

describe(TurnTokenBudget, () => {
    describe('getCharsPerTokenOf', () => {
        it('uses the French ratio for a French locale', () => {
            expect(TurnTokenBudget.getCharsPerTokenOf('fr-FR')).toBe(TurnTokenBudget.FR_CHARS_PER_TOKEN);
        });

        it('uses the English ratio for an English locale', () => {
            expect(TurnTokenBudget.getCharsPerTokenOf('en-US')).toBe(TurnTokenBudget.EN_CHARS_PER_TOKEN);
        });

        it('falls back to the conservative ratio for any other language', () => {
            expect(TurnTokenBudget.getCharsPerTokenOf('de-DE')).toBe(TurnTokenBudget.DEFAULT_CHARS_PER_TOKEN);
        });
    });

    describe('getTokensOf', () => {
        it('reads one turn', () => {
            const budget = new TurnTokenBudget(turnsOf(['aaaaaaa']), 'fr');

            expect(budget.getTokensOf(0, 0)).toBe(2);
        });

        it('reads a contiguous range of turns', () => {
            const budget = new TurnTokenBudget(turnsOf(['aaaaaaa', 'aaaaaaa', 'aaaaaaa']), 'fr');

            expect(budget.getTokensOf(1, 2)).toBe(4);
        });

        it('reads the whole transcript', () => {
            const budget = new TurnTokenBudget(turnsOf(['aaaaaaa', 'aaaaaaa']), 'fr');

            expect(budget.getTokensOf(0, 1)).toBe(4);
        });

        it('reads an empty range as zero', () => {
            const budget = new TurnTokenBudget(turnsOf(['aaaaaaa']), 'fr');

            expect(budget.getTokensOf(0, -1)).toBe(0);
        });
    });
});
