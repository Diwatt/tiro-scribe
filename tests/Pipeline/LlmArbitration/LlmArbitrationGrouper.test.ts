import { SpeechTurn } from '@/Entity/SpeechTurn';
import {
    LlmArbitrationCandidate,
    LlmArbitrationCandidateIndex,
    LlmArbitrationGrouper,
    LlmArbitrationGroup,
    LlmArbitrationMotive,
    TurnTokenBudget,
} from '@/Pipeline';

const grouper = new LlmArbitrationGrouper();

const turnOf = (id: string, text = 'bonjour'): SpeechTurn => new SpeechTurn(id, 0, 1_000, text, 'patient', 1);

const candidateAt = (turns: readonly SpeechTurn[], index: number): LlmArbitrationCandidateIndex =>
    new LlmArbitrationCandidateIndex(new LlmArbitrationCandidate(LlmArbitrationMotive.GrayBand, turns[index]), index);

const groupsOf = (turns: readonly SpeechTurn[], candidateIndexes: readonly number[]): readonly LlmArbitrationGroup[] =>
    grouper.group(
        turns,
        candidateIndexes.map((index) => candidateAt(turns, index)),
        new TurnTokenBudget(turns, 'fr'),
    ).groups;

const groupTokensOf = (turns: readonly SpeechTurn[]): number =>
    new TurnTokenBudget(turns, 'fr').getTokensOf(0, turns.length - 1);

describe(LlmArbitrationGrouper, () => {
    it('surrounds the candidate with one or two context turns each side', () => {
        const turns = ['t1', 't2', 't3', 't4', 't5'].map((id) => turnOf(id));

        const groups = groupsOf(turns, [2]);

        expect(groups).toHaveLength(1);
        expect(groups[0].startIndex).toBe(0);
        expect(groups[0].endIndex).toBe(4);
        expect(groups[0].candidates).toHaveLength(1);
    });

    it('keeps close candidates in one group', () => {
        const turns = Array.from({ length: 12 }, (_, index) => turnOf(`t${index}`));

        const groups = groupsOf(turns, [5, 7]);

        expect(groups).toHaveLength(1);
        expect(groups[0].candidates).toHaveLength(2);
    });

    it('splits distant candidates into chronological groups', () => {
        const turns = Array.from({ length: 20 }, (_, index) => turnOf(`t${index}`));

        const groups = groupsOf(turns, [1, 16]);

        expect(groups).toHaveLength(2);
        expect(groups[0].startIndex).toBe(0);
        expect(groups[1].endIndex).toBe(18);
    });

    it('bounds every group to the token budget', () => {
        const long = 'a'.repeat(700);
        const turns = Array.from({ length: 10 }, (_, index) => turnOf(`t${index}`, long));

        const groups = groupsOf(turns, [5]);

        expect(groups).toHaveLength(1);
        expect(groupTokensOf(turns.slice(groups[0].startIndex, groups[0].endIndex + 1))).toBeLessThanOrEqual(
            LlmArbitrationGrouper.MAX_REQUEST_TOKENS,
        );
    });

    it('cuts on whole turns, shrinking the context before dropping the candidate', () => {
        const turns = Array.from({ length: 9 }, (_, index) => turnOf(`t${index}`, 'a'.repeat(700)));
        turns[4] = turnOf('t4', 'a'.repeat(4_000));

        const groups = groupsOf(turns, [4]);

        expect(groups).toHaveLength(1);
        expect(groups[0].startIndex).toBe(4);
        expect(groups[0].endIndex).toBe(4);
    });

    it('counts a candidate larger than the whole budget as excluded', () => {
        const turns = [turnOf('t0'), turnOf('t1', 'a'.repeat(5_000))];

        const split = grouper.group(
            turns,
            [candidateAt(turns, 0), candidateAt(turns, 1)],
            new TurnTokenBudget(turns, 'fr'),
        );

        expect(split.groups).toHaveLength(1);
        expect(split.groups[0].candidates).toHaveLength(1);
        expect(split.excludedTurns).toBe(1);
    });

    it('returns no group without a candidate', () => {
        const turns = [turnOf('t0')];

        expect(groupsOf(turns, [])).toEqual([]);
    });
});
