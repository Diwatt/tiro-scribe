import { SpeechTurn } from '@/Entity/SpeechTurn';
import {
    LlmArbitrationMotive,
    LlmArbitrationRequest,
    LlmArbitrationTurn,
    SpeakerArbitrationConsensus,
    SpeakerArbitrationDecision,
    SpeakerArbitrationReason,
    SpeakerArbitrationSplitDecision,
} from '@/Pipeline';

const consensus = new SpeakerArbitrationConsensus();

const turnOf = (id: string, motive: LlmArbitrationMotive | null = null, text = 'bonjour'): LlmArbitrationTurn =>
    new LlmArbitrationTurn(new SpeechTurn(id, 0, 1_000, text, 'patient', 0.9), motive);

const requestOf = (turns: readonly LlmArbitrationTurn[]): LlmArbitrationRequest =>
    new LlmArbitrationRequest(turns, null, 'fr');

const decisionOf = (turnId: string, reason: SpeakerArbitrationReason, speakerLabel = 'therapist') =>
    new SpeakerArbitrationDecision(turnId, speakerLabel, reason);

const splitOf = (turnId: string, splitBeforeWord = 2, firstSpeaker = 'therapist', secondSpeaker = 'patient') =>
    new SpeakerArbitrationSplitDecision(turnId, splitBeforeWord, firstSpeaker, secondSpeaker);

describe(SpeakerArbitrationConsensus, () => {
    it('accepts an acoustic candidate decision', () => {
        const turns = [turnOf('t1', LlmArbitrationMotive.GrayBand)];

        const verdict = consensus.resolve(
            [requestOf(turns)],
            [decisionOf('t1', SpeakerArbitrationReason.AcousticUncertainty)],
            [],
        );

        expect(verdict.decisions).toHaveLength(1);
        expect(verdict.decisions[0].turnId).toBe('t1');
    });

    it('keeps the status quo when two groups contradict each other', () => {
        const turns = [turnOf('t1', LlmArbitrationMotive.GrayBand)];

        const verdict = consensus.resolve(
            [requestOf(turns), requestOf(turns)],
            [
                decisionOf('t1', SpeakerArbitrationReason.AcousticUncertainty, 'therapist'),
                decisionOf('t1', SpeakerArbitrationReason.AcousticUncertainty, 'patient'),
            ],
            [],
        );

        expect(verdict.decisions).toEqual([]);
    });

    it('refuses to move a trusted turn on acoustic uncertainty alone', () => {
        const turns = [turnOf('t1')];

        const verdict = consensus.resolve(
            [requestOf(turns)],
            [decisionOf('t1', SpeakerArbitrationReason.AcousticUncertainty)],
            [],
        );

        expect(verdict.decisions).toEqual([]);
    });

    it('moves a trusted turn on an explicit dialogue coherence', () => {
        const turns = [turnOf('t1')];

        const verdict = consensus.resolve(
            [requestOf(turns)],
            [decisionOf('t1', SpeakerArbitrationReason.DialogueCoherence)],
            [],
        );

        expect(verdict.decisions).toHaveLength(1);
    });

    it('requires unanimity across two overlapping groups on a trusted turn', () => {
        const turns = [turnOf('t1')];

        const verdict = consensus.resolve(
            [requestOf(turns), requestOf(turns)],
            [
                decisionOf('t1', SpeakerArbitrationReason.DialogueCoherence, 'therapist'),
                decisionOf('t1', SpeakerArbitrationReason.AcousticUncertainty, 'therapist'),
            ],
            [],
        );

        expect(verdict.decisions).toEqual([]);
    });

    it('accepts a split the groups propose identically', () => {
        const turns = [turnOf('t1', LlmArbitrationMotive.MixedVoices, 'bonjour comment allez-vous')];

        const verdict = consensus.resolve(
            [requestOf(turns), requestOf(turns)],
            [],
            [splitOf('t1', 2), splitOf('t1', 2)],
        );

        expect(verdict.splits).toHaveLength(1);
        expect(verdict.splits[0].splitBeforeWord).toBe(2);
    });

    it('keeps the status quo when two groups split at different words', () => {
        const turns = [turnOf('t1', LlmArbitrationMotive.MixedVoices, 'bonjour comment allez-vous')];

        const verdict = consensus.resolve([requestOf(turns), requestOf(turns)], [], [splitOf('t1', 2), splitOf('t1', 3)]);

        expect(verdict.splits).toEqual([]);
    });

    it('keeps the status quo when a split disagrees on a speaker', () => {
        const turns = [turnOf('t1', LlmArbitrationMotive.MixedVoices, 'bonjour comment allez-vous')];

        const verdict = consensus.resolve(
            [requestOf(turns), requestOf(turns)],
            [],
            [splitOf('t1', 2, 'therapist', 'patient'), splitOf('t1', 2, 'patient', 'therapist')],
        );

        expect(verdict.splits).toEqual([]);
    });

    it('refuses a turn proposed both as a split and as a relabel', () => {
        const turns = [turnOf('t1', LlmArbitrationMotive.MixedVoices, 'bonjour comment allez-vous')];

        const verdict = consensus.resolve(
            [requestOf(turns), requestOf(turns)],
            [decisionOf('t1', SpeakerArbitrationReason.AcousticUncertainty)],
            [splitOf('t1', 2)],
        );

        expect(verdict.decisions).toEqual([]);
        expect(verdict.splits).toEqual([]);
    });

    it('keeps a decision identical to the current label out of the result', () => {
        const turns = [turnOf('t1', LlmArbitrationMotive.GrayBand)];

        const verdict = consensus.resolve(
            [requestOf(turns)],
            [decisionOf('t1', SpeakerArbitrationReason.AcousticUncertainty, 'patient')],
            [],
        );

        expect(verdict.decisions).toEqual([]);
    });
});
