import { SpeechTurn } from '@/Entity/SpeechTurn';
import { EncounterSummaryPlanner } from '@/Pipeline/Summary/EncounterSummaryPlanner';

const turnOf = (index: number, startTime: number, endTime: number, text = 'bonjour'): SpeechTurn =>
    new SpeechTurn(`turn-${index}`, startTime, endTime, text, SpeechTurn.THERAPIST_SPEAKER_LABEL, 0.9);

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

    it('splits on the ten-minute cap even under the budget', () => {
        const blocks = planner.plan([turnOf(0, 0, 1_000), turnOf(1, 700_000, 700_500)]);

        expect(blocks).toHaveLength(2);
        expect(blocks[1].getStartTime()).toBe(700_000);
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

    it('resolves a citation by its 1-based block position', () => {
        const blocks = planner.plan([turnOf(0, 0, 1_000), turnOf(1, 1_000, 2_000)]);

        expect(blocks[0].getTurnAt(1)?.id).toBe('turn-0');
        expect(blocks[0].getTurnAt(2)?.id).toBe('turn-1');
        expect(blocks[0].getTurnAt(0)).toBeNull();
        expect(blocks[0].getTurnAt(3)).toBeNull();
    });
});
