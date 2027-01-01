/**
 * PassAsrSummary - the ASR totals of one encounter's pass: the audio and
 * transcription time, the rate they give, the median rate of the long segments
 * and how many segments were packed, short interior ones included.
 */
export class PassAsrSummary {
    public constructor(
        public readonly totalAudioMs: number,
        public readonly totalAsrMs: number,
        public readonly overallRtf: number | null,
        public readonly longSegmentMedianRtf: number | null,
        public readonly nbSegments: number,
        public readonly nbShortInterior: number,
    ) {}
}
