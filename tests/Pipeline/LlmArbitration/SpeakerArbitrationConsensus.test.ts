import { SpeechTurn } from '@/Entity/SpeechTurn';
import {
    LlmArbitrationMotive,
    LlmArbitrationRequest,
    LlmArbitrationTurn,
    SpeakerArbitrationConsensus,
    SpeakerArbitrationDecision,
    SpeakerArbitrationReason,
} from '@/Pipeline';

const consensus = new SpeakerArbitrationConsensus();

const turnOf = (id: string, motive: LlmArbitrationMotive | null = null): LlmArbitrationTurn =>
    new LlmArbitrationTurn(new SpeechTurn(id, 0, 1_000, 'bonjour', 'patient', 0.9), motive);

const requestOf = (turns: readonly LlmArbitrationTurn[]): LlmArbitrationRequest =>
    new LlmArbitrationRequest(turns, null, 'fr');

const decisionOf = (turnId: string, reason: SpeakerArbitrationReason, speakerLabel = 'therapist') =>
    new SpeakerArbitrationDecision(turnId, speakerLabel, reason);

describe(SpeakerArbitrationConsensus, () => {
    it('accepts an acoustic candidate decision', () => {
        const turns = [turnOf('t1', LlmArbitrationMotive.GrayBand)];

        const accepted = consensus.resolve(
            [requestOf(turns)],
            [decisionOf('t1', SpeakerArbitrationReason.AcousticUncertainty)],
        );

        expect(accepted).toHaveLength(1);
        expect(accepted[0].turnId).toBe('t1');
    });

    it('keeps the status quo when two groups contradict each other', () => {
        const turns = [turnOf('t1', LlmArbitrationMotive.GrayBand)];

        const accepted = consensus.resolve(
            [requestOf(turns), requestOf(turns)],
            [
                decisionOf('t1', SpeakerArbitrationReason.AcousticUncertainty, 'therapist'),
                decisionOf('t1', SpeakerArbitrationReason.AcousticUncertainty, 'patient'),
            ],
        );

        expect(accepted).toEqual([]);
    });

    it('ignores a turn no group proposed', () => {
        const accepted = consensus.resolve([requestOf([turnOf('t1', LlmArbitrationMotive.GrayBand)])], []);

        expect(accepted).toEqual([]);
    });

    it('refuses to move a trusted turn on acoustic uncertainty alone', () => {
        const turns = [turnOf('t1')];

        const accepted = consensus.resolve(
            [requestOf(turns)],
            [decisionOf('t1', SpeakerArbitrationReason.AcousticUncertainty)],
        );

        expect(accepted).toEqual([]);
    });

    it('moves a trusted turn on an explicit dialogue coherence', () => {
        const turns = [turnOf('t1')];

        const accepted = consensus.resolve(
            [requestOf(turns)],
            [decisionOf('t1', SpeakerArbitrationReason.DialogueCoherence)],
        );

        expect(accepted).toHaveLength(1);
    });

    it('requires unanimity across two overlapping groups on a trusted turn', () => {
        const turns = [turnOf('t1')];

        const accepted = consensus.resolve(
            [requestOf(turns), requestOf(turns)],
            [
                decisionOf('t1', SpeakerArbitrationReason.DialogueCoherence, 'therapist'),
                decisionOf('t1', SpeakerArbitrationReason.AcousticUncertainty, 'therapist'),
            ],
        );

        expect(accepted).toEqual([]);
    });

    it('keeps a decision identical to the current label out of the result', () => {
        const turns = [turnOf('t1', LlmArbitrationMotive.GrayBand)];

        const accepted = consensus.resolve(
            [requestOf(turns)],
            [decisionOf('t1', SpeakerArbitrationReason.AcousticUncertainty, 'patient')],
        );

        expect(accepted).toEqual([]);
    });
});
