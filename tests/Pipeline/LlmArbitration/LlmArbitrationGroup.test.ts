import { LlmArbitrationCandidate, LlmArbitrationGroup, LlmArbitrationMotive } from '@/Pipeline';
import { SpeechTurn } from '@/Entity/SpeechTurn';

const candidateOf = (id: string): LlmArbitrationCandidate =>
    new LlmArbitrationCandidate(
        LlmArbitrationMotive.GrayBand,
        new SpeechTurn(id, 0, 1_000, 'bonjour', 'patient', 1),
    );

describe(LlmArbitrationGroup, () => {
    it('withCandidate appends the candidate and keeps the opening turn', () => {
        const group = new LlmArbitrationGroup([candidateOf('t1')], 3, 0);

        const grown = group.withCandidate(candidateOf('t4'), 6);

        expect(grown.candidates.map((candidate) => candidate.turn.id)).toEqual(['t1', 't4']);
        expect(grown.startIndex).toBe(0);
        expect(grown.endIndex).toBe(6);
    });

    it('withCandidate leaves the original group untouched', () => {
        const group = new LlmArbitrationGroup([candidateOf('t1')], 3, 0);

        group.withCandidate(candidateOf('t4'), 6);

        expect(group.candidates).toHaveLength(1);
        expect(group.endIndex).toBe(3);
    });
});
