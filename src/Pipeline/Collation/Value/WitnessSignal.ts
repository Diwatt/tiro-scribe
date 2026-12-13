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

/**
 * WitnessSignal - one doubt the surgical witness raises over a reference
 * transcript: its cause, the audio span it covers, and the measured divergence
 * or confidence when the engine published one. The reference text itself is
 * never touched.
 */
export class WitnessSignal {
    public constructor(
        public readonly kind: WitnessSignalKind,
        public readonly reason: WitnessReason,
        public readonly startMs: number,
        public readonly endMs: number,
        public readonly turnId: string | null,
        public readonly sourceId: string,
        public readonly divergence: number | null,
        public readonly confidence: number | null,
    ) {}
}
