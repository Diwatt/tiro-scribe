/** What the witness reports: a hole the native engine heard and the reference
 * missed, or a reference turn a trusted engine reads very differently. */
export enum WitnessSignalKind {
    MissedSpeech = 'missed-speech',
    UncertainTurn = 'uncertain-turn',
}

/** Why the witness raised the signal: a structured cause, never a free text. */
export enum WitnessReason {
    TrackSpeechWithoutReference = 'track-speech-without-reference',
    StrongDivergence = 'strong-divergence',
}

/** WitnessCause - the kind of doubt the witness raises and its structured cause. */
export class WitnessCause {
    public constructor(
        public readonly kind: WitnessSignalKind,
        public readonly reason: WitnessReason,
    ) {}
}
