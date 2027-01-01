/** DecodeTruncation - whether one ASR segment decode hit its cap, how many
 * loops broke it and where the last break landed in the segment. */
export class DecodeTruncation {
    public constructor(
        public readonly isTruncated: boolean,
        public readonly nbLoopBreaks: number,
        public readonly loopBreakMs: number | null,
    ) {}
}
