import { SpeechTurn } from '@/Entity/SpeechTurn';
import {
    LlmArbitrationGrouper,
    LlmArbitrationMotive,
    LlmArbitrationTurn,
    TurnTokenBudget,
} from '@/Pipeline';

const grouper = new LlmArbitrationGrouper();

const turnOf = (id: string, text = 'bonjour', motive: LlmArbitrationMotive | null = null): LlmArbitrationTurn =>
    new LlmArbitrationTurn(new SpeechTurn(id, 0, 1_000, text, 'patient', 1), motive);

const splitOf = (turns: readonly LlmArbitrationTurn[]) =>
    grouper.group(turns, new TurnTokenBudget(turns.map((arbitrationTurn) => arbitrationTurn.turn), 'fr'));

describe(LlmArbitrationGrouper, () => {
    it('covers every turn of a short transcript in one group', () => {
        const turns = Array.from({ length: 10 }, (_, index) => turnOf(`t${index}`));

        const split = splitOf(turns);

        expect(split.groups).toHaveLength(1);
        expect(split.groups[0].turns.map((arbitrationTurn) => arbitrationTurn.turn.id)).toEqual(
            turns.map((arbitrationTurn) => arbitrationTurn.turn.id),
        );
    });

    it('shares exactly three turns between two consecutive groups', () => {
        const turns = Array.from({ length: 12 }, (_, index) => turnOf(`t${index}`, 'a'.repeat(700)));

        const split = splitOf(turns);

        expect(split.groups).toHaveLength(3);
        expect(split.groups[0].endIndex - split.groups[1].startIndex + 1).toBe(LlmArbitrationGrouper.OVERLAP_TURNS);
        expect(split.groups[1].endIndex - split.groups[2].startIndex + 1).toBe(LlmArbitrationGrouper.OVERLAP_TURNS);
    });

    it('bounds every group to the token budget, on whole turns', () => {
        const turns = Array.from({ length: 12 }, (_, index) => turnOf(`t${index}`, 'a'.repeat(700)));
        const tokenBudget = new TurnTokenBudget(
            turns.map((arbitrationTurn) => arbitrationTurn.turn),
            'fr',
        );

        const split = splitOf(turns);

        for (const group of split.groups) {
            expect(tokenBudget.getTokensOf(group.startIndex, group.endIndex)).toBeLessThanOrEqual(
                LlmArbitrationGrouper.MAX_REQUEST_TOKENS,
            );
        }
    });

    it('keeps the motif of every turn', () => {
        const turns = [
            turnOf('t0'),
            turnOf('t1', 'bonjour', LlmArbitrationMotive.GrayBand),
            turnOf('t2', 'bonjour', LlmArbitrationMotive.MixedVoices),
        ];

        const split = splitOf(turns);

        expect(split.groups[0].turns.map((arbitrationTurn) => arbitrationTurn.motive)).toEqual([
            null,
            LlmArbitrationMotive.GrayBand,
            LlmArbitrationMotive.MixedVoices,
        ]);
        expect(split.groups[0].getCandidates().map((arbitrationTurn) => arbitrationTurn.turn.id)).toEqual([
            't1',
            't2',
        ]);
    });

    it('counts a turn larger than the whole budget as excluded', () => {
        const turns = [turnOf('t0'), turnOf('t1', 'a'.repeat(5_000)), turnOf('t2')];

        const split = splitOf(turns);

        expect(split.excludedTurns).toBe(1);
        expect(split.groups.flatMap((group) => group.turns.map((arbitrationTurn) => arbitrationTurn.turn.id))).toEqual([
            't0',
            't2',
        ]);
    });

    it('returns no group without a turn', () => {
        expect(splitOf([])).toEqual({ excludedTurns: 0, groups: [] });
    });

    it('advances strictly when a group holds three turns that fill the budget', () => {
        const turns = Array.from({ length: 5 }, (_, index) => turnOf(`t${index}`, 'a'.repeat(1_400)));

        const split = splitOf(turns);

        // 3 × 400 tokens fill the budget: the requested 3-turn overlap no longer
        // fits, so strict progression wins and the overlap shrinks to 2 turns.
        expect(split.groups.map((group) => group.startIndex)).toEqual([0, 1, 2]);
        expect(split.groups[0].endIndex).toBe(2);
        expect(split.groups[2].endIndex).toBe(4);
    });

    it('caps a group at MAX_REQUEST_TURNS even under the token budget', () => {
        const turns = Array.from({ length: 25 }, (_, index) => turnOf(`t${index}`));

        const split = splitOf(turns);

        expect(split.groups).toHaveLength(2);
        expect(split.groups[0].turns).toHaveLength(LlmArbitrationGrouper.MAX_REQUEST_TURNS);
        expect(split.groups[1].turns.length).toBeLessThanOrEqual(LlmArbitrationGrouper.MAX_REQUEST_TURNS);
    });
});
