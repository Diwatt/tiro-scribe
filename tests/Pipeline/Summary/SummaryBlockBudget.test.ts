import { SpeechTurn } from '@/Entity/SpeechTurn';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { SummaryBlockBudget } from '@/Pipeline/Summary/Value/SummaryBlockBudget';

const turnOf = (text: string, startTime: number, endTime: number): SpeechTurn =>
    new SpeechTurn('turn', startTime, endTime, text, 0.9, new SpeakerAttribution(SpeechTurn.THERAPIST_SPEAKER_LABEL));

describe(SummaryBlockBudget, () => {
    const budget = new SummaryBlockBudget(100, 10_000, 8);

    describe('getLineCost', () => {
        it('adds the line overhead to the turn text', () => {
            expect(budget.getLineCost(turnOf('bonjour', 0, 1_000))).toBe(15);
        });
    });

    describe('getPrefixCosts', () => {
        it('sums the line costs cumulatively from zero', () => {
            const turns = [turnOf('bonjour', 0, 1_000), turnOf('salut', 1_000, 2_000)];

            expect(budget.getPrefixCosts(turns)).toEqual([0, 15, 28]);
        });

        it('answers a single zero for an empty transcript', () => {
            expect(budget.getPrefixCosts([])).toEqual([0]);
        });
    });

    describe('getRangeCost', () => {
        it('reads the cost of a range from the prefix sums', () => {
            expect(budget.getRangeCost([0, 15, 28], 1, 2)).toBe(13);
        });
    });

    describe('isRangeWithinLimits', () => {
        const turns = [
            turnOf('a'.repeat(40), 0, 1_000),
            turnOf('b'.repeat(40), 1_000, 2_000),
            turnOf('c'.repeat(40), 2_000, 3_000),
        ];
        const prefixCosts = budget.getPrefixCosts(turns);

        it('accepts a range under the character budget and the duration cap', () => {
            expect(budget.isRangeWithinLimits(turns, prefixCosts, 0, 2)).toBe(true);
        });

        it('rejects a range over the character budget', () => {
            expect(budget.isRangeWithinLimits(turns, prefixCosts, 0, 3)).toBe(false);
        });

        it('rejects a range over the duration cap', () => {
            const shortBudget = new SummaryBlockBudget(100, 500, 8);

            expect(shortBudget.isRangeWithinLimits(turns, prefixCosts, 0, 2)).toBe(false);
        });

        it('accepts a single turn inside both caps', () => {
            expect(budget.isRangeWithinLimits(turns, prefixCosts, 1, 2)).toBe(true);
        });
    });
});
