/** Fixed Parakeet encoder mel input: normalized real frames then zero padding. */
export class AsrMelInput {
    public constructor(
        public readonly values: Float32Array,
        public readonly numFrames: number,
        public readonly numMelBins: number,
        public readonly realFrames: number,
    ) {}
}
