/**
 * PauseThreshold - the pause lengths of the encounter measures, in milliseconds:
 * below minPauseMs a gap is a consonant micro-occlusion, past longPauseMs a
 * pause counts long, and past maxPauseMs it is a measurement gap, not a pause.
 */
export class PauseThreshold {
    public constructor(
        public readonly longPauseMs: number,
        public readonly maxPauseMs: number,
        public readonly minPauseMs: number,
    ) {}
}
