/** VoicedCoverage - how many analysis frames the turn had and the share that carried voice. */
export class VoicedCoverage {
    public constructor(
        public readonly nbFrames: number,
        public readonly voicedRatio: number,
    ) {}
}
