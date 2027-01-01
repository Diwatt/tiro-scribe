import { SpeechTurn } from '@/Entity/SpeechTurn';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { EvenBlockSplitter } from '@/Pipeline/Summary/EvenBlockSplitter';
import { SummaryBlockBudget } from '@/Pipeline/Summary/Value/SummaryBlockBudget';
import { SpeakerTurnLine } from '@/Pipeline/Summary/Value/SpeakerTurnLine';

const lineOf = (index: number, startTime: number, endTime: number): SpeakerTurnLine =>
    new SpeakerTurnLine(SpeechTurn.THERAPIST_SPEAKER_LABEL, [
        new SpeechTurn(`turn-${index}`, startTime, endTime, 'a'.repeat(40), 0.9, new SpeakerAttribution(SpeechTurn.THERAPIST_SPEAKER_LABEL)),
    ]);

const cutIndicesOf = (lines: readonly SpeakerTurnLine[], budget: SummaryBlockBudget, nbBlocks: number): number[] | null =>
    new EvenBlockSplitter(lines, budget, budget.getPrefixCosts(lines), nbBlocks).getCutIndices();

describe(EvenBlockSplitter, () => {
    const budget = new SummaryBlockBudget(100, 10_000, 8);

    it('splits near-equal blocks from zero to the line count', () => {
        const lines = [0, 1, 2, 3].map((index) => lineOf(index, index * 1_000, index * 1_000 + 200));

        expect(cutIndicesOf(lines, budget, 2)).toEqual([0, 2, 4]);
    });

    it('answers null when no block fits the character budget', () => {
        const lines = [lineOf(0, 0, 200), lineOf(1, 1_000, 1_200)];
        const shortBudget = new SummaryBlockBudget(10, 10_000, 8);

        expect(cutIndicesOf(lines, shortBudget, 2)).toBeNull();
    });

    it('keeps every block under the duration cap', () => {
        const lines = [lineOf(0, 0, 200), lineOf(1, 1_000, 1_200), lineOf(2, 2_000, 2_200)];
        const shortBudget = new SummaryBlockBudget(100, 1_500, 8);

        expect(cutIndicesOf(lines, shortBudget, 2)).toEqual([0, 2, 3]);
    });
});
