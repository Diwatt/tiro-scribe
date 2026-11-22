/** A curve over the encounter (pitch, pace or intensity), with an optional low/high band. */
export class VoiceTrack {
    public constructor(
        public readonly values: ReadonlyArray<number>,
        public readonly scaleMin: number,
        public readonly scaleMax: number,
        public readonly bandLows: ReadonlyArray<number> = [],
        public readonly bandHighs: ReadonlyArray<number> = [],
    ) {}

    public getMedian(): number {
        if (this.values.length === 0) {
            return 0;
        }
        const sorted = [...this.values].sort((left, right) => left - right);
        const middle = Math.floor(sorted.length / 2);

        return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
    }

    public hasBand(): boolean {
        return this.bandLows.length === this.values.length && this.bandHighs.length === this.values.length;
    }
}
