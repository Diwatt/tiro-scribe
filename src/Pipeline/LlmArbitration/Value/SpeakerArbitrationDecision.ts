/** Why the LLM proposes a relabel: the acoustics already doubted the turn, or
 * the dialogue itself proves the other voice (a literal correction, a question
 * addressed to the other voice). Only the second one may move a turn the
 * diarization trusted. */
export enum SpeakerArbitrationReason {
    AcousticUncertainty = 'acoustic_uncertainty',
    DialogueCoherence = 'dialogue_coherence',
}

/** One relabel proposed by the LLM: the turn, the speaker it should carry and
 * the proof it answers to. */
export class SpeakerArbitrationDecision {
    public constructor(
        public readonly turnId: string,
        public readonly speakerLabel: string,
        public readonly reason: SpeakerArbitrationReason,
    ) {}
}
