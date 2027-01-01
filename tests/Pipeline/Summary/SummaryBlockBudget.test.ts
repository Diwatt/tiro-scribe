import { SpeechTurn } from '@/Entity/SpeechTurn';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { SummaryBlockBudget } from '@/Pipeline/Summary/Value/SummaryBlockBudget';
import { SpeakerTurnLine } from '@/Pipeline/Summary/Value/SpeakerTurnLine';

const turnOf = (text: string, startTime: number, endTime: number): SpeechTurn =>
    new SpeechTurn('turn', startTime, endTime, text, 0.9, new SpeakerAttribution(SpeechTurn.THERAPIST_SPEAKER_LABEL));

const lineOf = (text: string, startTime: number, endTime: number): SpeakerTurnLine =>
    new SpeakerTurnLine(SpeechTurn.THERAPIST_SPEAKER_LABEL, [turnOf(text, startTime, endTime)]);

describe(SummaryBlockBudget, () => {
    const budget = new SummaryBlockBudget(100, 10_000, 8);

    describe('getLineCost', () => {
        it('adds the line overhead to the line text', () => {
            expect(budget.getLineCost(lineOf('bonjour', 0, 1_000))).toBe(15);
        });

        it('counts the speaker prefix and the newline once for a merged line', () => {
            const merged = new SpeakerTurnLine(SpeechTurn.THERAPIST_SPEAKER_LABEL, [
                turnOf('bonjour', 0, 1_000),
                turnOf('salut', 1_000, 2_000),
            ]);

            expect(budget.getLineCost(merged)).toBe(21);
        });
    });

    describe('getPrefixCosts', () => {
        it('sums the line costs cumulatively from zero', () => {
            const lines = [lineOf('bonjour', 0, 1_000), lineOf('salut', 1_000, 2_000)];

            expect(budget.getPrefixCosts(lines)).toEqual([0, 15, 28]);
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
        const lines = [
            lineOf('a'.repeat(40), 0, 1_000),
            lineOf('b'.repeat(40), 1_000, 2_000),
            lineOf('c'.repeat(40), 2_000, 3_000),
        ];
        const prefixCosts = budget.getPrefixCosts(lines);

        it('accepts a range under the character budget and the duration cap', () => {
            expect(budget.isRangeWithinLimits(lines, prefixCosts, 0, 2)).toBe(true);
        });

        it('rejects a range over the character budget', () => {
            expect(budget.isRangeWithinLimits(lines, prefixCosts, 0, 3)).toBe(false);
        });

        it('rejects a range over the duration cap', () => {
            const shortBudget = new SummaryBlockBudget(100, 500, 8);

            expect(shortBudget.isRangeWithinLimits(lines, prefixCosts, 0, 2)).toBe(false);
        });

        it('accepts a single line inside both caps', () => {
            expect(budget.isRangeWithinLimits(lines, prefixCosts, 1, 2)).toBe(true);
        });
    });
});
