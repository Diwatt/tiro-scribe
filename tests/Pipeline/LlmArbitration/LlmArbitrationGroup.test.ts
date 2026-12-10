import { SpeechTurn } from '@/Entity/SpeechTurn';
import { LlmArbitrationGroup, LlmArbitrationMotive, LlmArbitrationTurn } from '@/Pipeline';

const turnOf = (id: string, motive: LlmArbitrationMotive | null): LlmArbitrationTurn =>
    new LlmArbitrationTurn(new SpeechTurn(id, 0, 1_000, 'bonjour', 'patient', 1), motive);

describe(LlmArbitrationGroup, () => {
    it('answers the turns the LLM may relabel', () => {
        const group = new LlmArbitrationGroup(
            [turnOf('t0', null), turnOf('t1', LlmArbitrationMotive.GrayBand), turnOf('t2', null)],
            2,
            0,
        );

        expect(group.getCandidates().map((candidate) => candidate.turn.id)).toEqual(['t1']);
    });

    it('keeps every turn in reading order', () => {
        const group = new LlmArbitrationGroup([turnOf('t0', null), turnOf('t1', null)], 1, 0);

        expect(group.turns.map((arbitrationTurn) => arbitrationTurn.turn.id)).toEqual(['t0', 't1']);
    });
});
