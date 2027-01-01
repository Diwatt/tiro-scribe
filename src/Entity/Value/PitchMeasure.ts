/** PitchMeasure - the fundamental frequency of a turn: its median, its dispersion and its compact histogram. */
export class PitchMeasure {
    public constructor(
        public readonly medianHz: number,
        public readonly dispersionSemitones: number,
        public readonly histogram: readonly number[],
    ) {}
}
