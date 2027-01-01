import { SpeechTurn } from '@/Entity/SpeechTurn';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { EncounterSummaryPlanner } from '@/Pipeline/Summary/EncounterSummaryPlanner';
import { SpeakerLineAssembler } from '@/Pipeline/Summary/SpeakerLineAssembler';
import type { SummaryBlockPlan } from '@/Pipeline/Summary/Value/SummaryBlockPlan';
import type { SpeakerTurnLine } from '@/Pipeline/Summary/Value/SpeakerTurnLine';

const turnOf = (
    index: number,
    startTime: number,
    endTime: number,
    text = 'bonjour',
    speaker: string = SpeechTurn.THERAPIST_SPEAKER_LABEL,
): SpeechTurn =>
    new SpeechTurn(`turn-${index}`, startTime, endTime, text, 0.9, new SpeakerAttribution(speaker));

const turnsOf = (sizes: readonly number[], spacingMs = 1_000): SpeechTurn[] =>
    sizes.map((size, index) =>
        turnOf(
            index,
            index * spacingMs,
            index * spacingMs + 500,
            'a'.repeat(size),
            index % 2 === 0 ? SpeechTurn.THERAPIST_SPEAKER_LABEL : 'patient',
        ),
    );

const turnIdsOf = (block: SummaryBlockPlan): string[] =>
    block.lines.flatMap((line) => line.turns.map((turn) => turn.id));

// The planner's line cost: the speaker prefix and the newline once per merged line.
const lineCostOf = (block: SummaryBlockPlan): number =>
    block.lines.reduce((sum, line) => sum + line.getText().length + 8, 0);

const durationOf = (block: SummaryBlockPlan): number => block.getEndTime() - block.getStartTime();

describe(EncounterSummaryPlanner, () => {
    const planner = new EncounterSummaryPlanner(new SpeakerLineAssembler());

    it('returns no block for an empty transcript', () => {
        expect(planner.plan([])).toEqual([]);
    });

    it('keeps a short encounter in one block', () => {
        const blocks = planner.plan([turnOf(0, 0, 1_000), turnOf(1, 1_000, 2_000)]);

        expect(blocks).toHaveLength(1);
        expect(blocks[0].index).toBe(0);
        expect(blocks[0].getStartTime()).toBe(0);
        expect(blocks[0].getEndTime()).toBe(2_000);
        expect(blocks[0].lines).toHaveLength(1);
        expect(blocks[0].lines[0].turns).toHaveLength(2);
    });

    it('merges the consecutive turns of one speaker into one prompt line', () => {
        const turns = [
            turnOf(0, 0, 1_000, 'je dors mal', 'patient'),
            turnOf(1, 1_000, 2_000, 'et je travaille trop', 'patient'),
            turnOf(2, 2_000, 3_000, 'et la nuit ?'),
            turnOf(3, 3_000, 4_000, 'je me réveille', 'patient'),
            turnOf(4, 4_000, 5_000, 'presque chaque nuit', 'patient'),
        ];

        const blocks = planner.plan(turns);

        expect(blocks).toHaveLength(1);
        expect(blocks[0].lines.map((line) => line.getText())).toEqual([
            'je dors mal et je travaille trop',
            'et la nuit ?',
            'je me réveille presque chaque nuit',
        ]);
        expect(turnIdsOf(blocks[0])).toEqual(['turn-0', 'turn-1', 'turn-2', 'turn-3', 'turn-4']);
    });

    it('cuts a long monologue between original turns instead of building an oversized line', () => {
        const longText = 'a'.repeat(3_000);
        const turns = [0, 1, 2, 3].map((index) =>
            turnOf(index, index * 1_000, index * 1_000 + 500, longText, 'patient'),
        );

        const blocks = planner.plan(turns);

        expect(blocks).toHaveLength(2);
        expect(blocks.map((block) => block.lines[0].turns.length)).toEqual([3, 1]);
        expect(blocks.flatMap(turnIdsOf)).toEqual(['turn-0', 'turn-1', 'turn-2', 'turn-3']);
        expect(blocks.every((block) => lineCostOf(block) <= EncounterSummaryPlanner.CHAR_BUDGET)).toBe(true);
    });

    it('keeps the fifteen-minute cap when one speaker talks across it', () => {
        const turns = [
            turnOf(0, 0, 500, 'début', 'patient'),
            turnOf(1, 400_000, 400_500, 'milieu', 'patient'),
            turnOf(2, 950_000, 950_500, 'fin', 'patient'),
        ];

        const blocks = planner.plan(turns);

        expect(blocks).toHaveLength(2);
        expect(blocks.map((block) => block.lines.length)).toEqual([1, 1]);
        expect(blocks[0].lines[0].turns.map((turn) => turn.id)).toEqual(['turn-0', 'turn-1']);
        expect(blocks.every((block) => durationOf(block) <= EncounterSummaryPlanner.BLOCK_MAX_DURATION_MS)).toBe(true);
    });

    it('splits on the prompt budget, not on the clock', () => {
        const longText = 'a'.repeat(Math.floor(EncounterSummaryPlanner.CHAR_BUDGET / 2));
        const blocks = planner.plan([turnOf(0, 0, 1_000, longText), turnOf(1, 1_000, 2_000, longText)]);

        expect(blocks).toHaveLength(2);
        expect(blocks[0].lines).toHaveLength(1);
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

        expect(blocks.flatMap(turnIdsOf)).toEqual(['turn-0', 'turn-1']);
        expect(blocks.every((block) => turnIdsOf(block).length > 0)).toBe(true);
    });

    it('covers every turn across the blocks in reading order', () => {
        const blocks = planner.plan([turnOf(0, 0, 1_000), turnOf(1, 1_000, 2_000)]);

        expect(blocks.flatMap(turnIdsOf)).toEqual(['turn-0', 'turn-1']);
    });

    it('balances a two-block transcript instead of filling the first block', () => {
        const turns = turnsOf([3_000, 3_000, 3_000, 3_000]);

        const blocks = planner.plan(turns);

        expect(blocks).toHaveLength(2);
        expect(blocks.map((block) => turnIdsOf(block).length)).toEqual([2, 2]);
        expect(Math.max(...blocks.map(lineCostOf))).toBeLessThanOrEqual(EncounterSummaryPlanner.CHAR_BUDGET);
        expect(blocks.flatMap(turnIdsOf)).toEqual(turns.map((turn) => turn.id));
    });

    it('balances four blocks without adding one', () => {
        const turns = turnsOf([3_000, 3_000, 3_000, 3_000, 3_000, 3_000, 3_000, 3_000, 3_000, 3_000]);

        const blocks = planner.plan(turns);

        expect(blocks).toHaveLength(4);
        const sizes = blocks.map((block) => turnIdsOf(block).length).sort((left, right) => left - right);
        expect(sizes).toEqual([2, 2, 3, 3]);
        expect(Math.max(...blocks.map(lineCostOf))).toBeLessThanOrEqual(EncounterSummaryPlanner.CHAR_BUDGET);
        expect(blocks.every((block) => durationOf(block) <= EncounterSummaryPlanner.BLOCK_MAX_DURATION_MS)).toBe(true);
        expect(blocks.flatMap(turnIdsOf)).toEqual(turns.map((turn) => turn.id));
    });

    it('keeps every balanced block under the fifteen-minute cap', () => {
        const turns = turnsOf([3_000, 3_000, 3_000, 3_000], 700_000);

        const blocks = planner.plan(turns);

        expect(blocks).toHaveLength(2);
        expect(blocks.map((block) => turnIdsOf(block).length)).toEqual([2, 2]);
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
        expect(blocks.map((block) => turnIdsOf(block).length)).toEqual([1, 2, 1]);
        expect(blocks.every((block) => durationOf(block) <= EncounterSummaryPlanner.BLOCK_MAX_DURATION_MS)).toBe(true);
    });

    it('counts the line overhead once per merged line in the block cost', () => {
        const merged: readonly SpeakerTurnLine[] = planner.plan([
            turnOf(0, 0, 1_000, 'a'.repeat(3_000), 'patient'),
            turnOf(1, 1_000, 2_000, 'b'.repeat(3_000), 'patient'),
        ])[0].lines;

        expect(merged).toHaveLength(1);
        expect(merged[0].getText().length).toBe(6_001);
    });
});
