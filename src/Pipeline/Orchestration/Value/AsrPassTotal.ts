/** AsrPassTotal - the ASR timing totals recorded for one encounter's pass:
 * what the pass_summary tuning event is built from at completion. */
export class AsrPassTotal {
    public constructor(
        public readonly totalAudioMs: number,
        public readonly totalAsrMs: number,
        public readonly nbSegments: number,
        public readonly longRtfs: readonly number[],
        public readonly nbShortInterior: number,
    ) {}
}
