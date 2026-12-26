/** One joint decision for a scored encoder frame: the best token and the
 * duration class mapped to its frame advance. */
export class TdtFrameDecision {
    public constructor(
        public readonly tokenId: number,
        public readonly durationFrames: number,
    ) {}
}
