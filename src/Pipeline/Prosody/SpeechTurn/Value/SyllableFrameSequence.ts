/** The syllable detection grid of one turn: per-frame dBFS levels, projected voicing and frame hop. */
export class SyllableFrameSequence {
    public constructor(
        public readonly levelsDbfs: readonly number[],
        public readonly voicedFrames: readonly boolean[],
        public readonly hopMs: number,
    ) {}
}
