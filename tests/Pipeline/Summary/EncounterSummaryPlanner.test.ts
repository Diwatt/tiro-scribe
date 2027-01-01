import { SpeechTurn } from '@/Entity/SpeechTurn';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { EncounterSummaryPlanner } from '@/Pipeline/Summary/EncounterSummaryPlanner';
import type { SummaryBlockPlan } from '@/Pipeline/Summary/Value/SummaryBlockPlan';

const turnOf = (index: number, startTime: number, endTime: number, text = 'bonjour'): SpeechTurn =>
    new SpeechTurn(`turn-${index}`, startTime, endTime, text, 0.9, new SpeakerAttribution(SpeechTurn.THERAPIST_SPEAKER_LABEL));

const turnsOf = (sizes: readonly number[], spacingMs = 1_000): SpeechTurn[] =>
    sizes.map((size, index) => turnOf(index, index * spacingMs, index * spacingMs + 500, 'a'.repeat(size)));

// The planner's line cost: the speaker prefix and the newline on top of the text.
const lineCostOf = (block: SummaryBlockPlan): number =>
    block.turns.reduce((sum, turn) => sum + turn.text.length + 8, 0);

const durationOf = (block: SummaryBlockPlan): number => block.getEndTime() - block.getStartTime();

describe(EncounterSummaryPlanner, () => {
    const planner = new EncounterSummaryPlanner();

    it('returns no block for an empty transcript', () => {
        expect(planner.plan([])).toEqual([]);
    });

    it('keeps a short encounter in one block', () => {
        const blocks = planner.plan([turnOf(0, 0, 1_000), turnOf(1, 1_000, 2_000)]);

        expect(blocks).toHaveLength(1);
        expect(blocks[0].turns).toHaveLength(2);
        expect(blocks[0].index).toBe(0);
        expect(blocks[0].getStartTime()).toBe(0);
        expect(blocks[0].getEndTime()).toBe(2_000);
    });

    it('splits on the prompt budget, not on the clock', () => {
        const longText = 'a'.repeat(Math.floor(EncounterSummaryPlanner.CHAR_BUDGET / 2));
        const blocks = planner.plan([turnOf(0, 0, 1_000, longText), turnOf(1, 1_000, 2_000, longText)]);

        expect(blocks).toHaveLength(2);
        expect(blocks[0].turns).toHaveLength(1);
        expect(blocks[1].index).toBe(1);
    });

    it('recalibrates the block budget on the measured French ratio', () => {
        expect(EncounterSummaryPlanner.PROMPT_TOKEN_BUDGET).toBe(3_400);
        expect(EncounterSummaryPlanner.PROMPT_OVERHEAD_TOKENS).toBe(200);
        expect(EncounterSummaryPlanner.CHARS_PER_TOKEN).toBe(3.1);
        expect(EncounterSummaryPlanner.CHAR_BUDGET).toBe(9_920);
        expect(EncounterSummaryPlanner.BLOCK_MAX_DURATION_MS).toBe(900_000);
    });

    it('splits on the fifteen-minute cap even under the budget', () => {
        const blocks = planner.plan([turnOf(0, 0, 1_000), turnOf(1, 1_000_000, 1_000_500)]);

        expect(blocks).toHaveLength(2);
        expect(blocks[1].getStartTime()).toBe(1_000_000);
    });

    it('keeps an eleven-minute calm stretch inside one block', () => {
        const blocks = planner.plan([turnOf(0, 0, 1_000), turnOf(1, 700_000, 700_500)]);

        expect(blocks).toHaveLength(1);
    });

    it('never splits a turn across two blocks', () => {
        const blocks = planner.plan([
            turnOf(0, 0, 1_000, 'a'.repeat(EncounterSummaryPlanner.CHAR_BUDGET)),
            turnOf(1, 1_000, 2_000, 'b'),
        ]);
        const covered = blocks.flatMap((block) => block.turns.map((turn) => turn.id));

        expect(covered).toEqual(['turn-0', 'turn-1']);
        expect(blocks.every((block) => block.turns.length > 0)).toBe(true);
    });

    it('covers every turn across the blocks in reading order', () => {
        const blocks = planner.plan([turnOf(0, 0, 1_000), turnOf(1, 1_000, 2_000)]);

        expect(blocks.flatMap((block) => block.turns.map((turn) => turn.id))).toEqual(['turn-0', 'turn-1']);
    });

    it('balances a two-block transcript instead of filling the first block', () => {
        const turns = turnsOf([3_000, 3_000, 3_000, 3_000]);

        const blocks = planner.plan(turns);

        expect(blocks).toHaveLength(2);
        expect(blocks.map((block) => block.turns.length)).toEqual([2, 2]);
        expect(Math.max(...blocks.map(lineCostOf))).toBeLessThanOrEqual(EncounterSummaryPlanner.CHAR_BUDGET);
        expect(blocks.flatMap((block) => block.turns.map((turn) => turn.id))).toEqual(
            turns.map((turn) => turn.id),
        );
    });

    it('balances four blocks without adding one', () => {
        const turns = turnsOf([3_000, 3_000, 3_000, 3_000, 3_000, 3_000, 3_000, 3_000, 3_000, 3_000]);

        const blocks = planner.plan(turns);

        expect(blocks).toHaveLength(4);
        const sizes = blocks.map((block) => block.turns.length).sort((left, right) => left - right);
        expect(sizes).toEqual([2, 2, 3, 3]);
        expect(Math.max(...blocks.map(lineCostOf))).toBeLessThanOrEqual(EncounterSummaryPlanner.CHAR_BUDGET);
        expect(blocks.every((block) => durationOf(block) <= EncounterSummaryPlanner.BLOCK_MAX_DURATION_MS)).toBe(true);
        expect(blocks.flatMap((block) => block.turns.map((turn) => turn.id))).toEqual(
            turns.map((turn) => turn.id),
        );
    });

    it('keeps every balanced block under the fifteen-minute cap', () => {
        const turns = turnsOf([3_000, 3_000, 3_000, 3_000], 700_000);

        const blocks = planner.plan(turns);

        expect(blocks).toHaveLength(2);
        expect(blocks.map((block) => block.turns.length)).toEqual([2, 2]);
        expect(blocks.every((block) => durationOf(block) <= EncounterSummaryPlanner.BLOCK_MAX_DURATION_MS)).toBe(true);
    });

    it('respects the fifteen-minute cap across a long silence', () => {
        const turns = [
            turnOf(0, 0, 500, 'a'.repeat(3_000)),
            turnOf(1, 950_000, 950_500, 'a'.repeat(3_000)),
            turnOf(2, 1_000_000, 1_000_500, 'a'.repeat(3_000)),
            turnOf(3, 1_950_000, 1_950_500, 'a'.repeat(3_000)),
        ];

        const blocks = planner.plan(turns);

        expect(blocks).toHaveLength(3);
        expect(blocks.map((block) => block.turns.length)).toEqual([1, 2, 1]);
        expect(blocks.every((block) => durationOf(block) <= EncounterSummaryPlanner.BLOCK_MAX_DURATION_MS)).toBe(true);
    });
});
