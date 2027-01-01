/** VoicedFrameShare - how many analysis frames the turn had and the share that carried voice. */
export class VoicedFrameShare {
    public constructor(
        public readonly nbFrames: number,
        public readonly voicedRatio: number,
    ) {}
}
