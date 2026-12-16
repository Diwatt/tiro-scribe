/** A curve over the encounter (pitch, pace or intensity), with an optional habit band. */
import { Statistics } from '@/Math';

export class ProsodyTrack {
    public constructor(
        public readonly values: readonly number[],
        public readonly scaleMin: number,
        public readonly scaleMax: number,
        public readonly bandLows: readonly number[] = [],
        public readonly bandHighs: readonly number[] = [],
    ) {}

    public static fillGaps(values: readonly (number | null)[]): number[] {
        let carried: number | null = null;
        for (const value of values) {
            if (value !== null) {
                carried = value;
                break;
            }
        }
        if (carried === null) {
            return [];
        }
        const filled: number[] = [];
        for (const value of values) {
            if (value !== null) {
                carried = value;
            }
            filled.push(carried);
        }

        return filled;
    }

    public getMedian(): number {
        return Statistics.getMedianOf(this.values);
    }

    public hasBand(): boolean {
        return this.bandLows.length === this.values.length && this.bandHighs.length === this.values.length;
    }

    /** The same curve framed by the patient's usual band. */
    public withBand(low: number, high: number): ProsodyTrack {
        return new ProsodyTrack(
            this.values,
            this.scaleMin,
            this.scaleMax,
            this.values.map(() => low),
            this.values.map(() => high),
        );
    }
}
