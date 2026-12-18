import { Statistics } from '@/Math';
import { HabitStatus } from './HabitStatus';
import { ShiftDirection } from './ShiftDirection';

/**
 * HabitRange - the patient's usual band: median +/- margin multiplier times a
 * robust spread (1.4826 * MAD, or IQR / 1.349). The multiplier is wide on short
 * histories and tightens to 3.7 at 9-10 encounters (heavy-tail calibration, Lot 2);
 * identical histories arm no band unless a minimum spread floor is given.
 */
export class HabitRange {
    /** 1.4826 turns the median absolute deviation into a standard-deviation unit. */
    public static readonly MAD_TO_SIGMA_FACTOR = 1.4826;
    /** 1.349 is the same standard-deviation conversion for the interquartile range. */
    public static readonly IQR_TO_SIGMA_FACTOR = 1.349;
    /** Never loosens with history: 6.7 at five encounters, plateauing at 3.7 from nine. */
    public static readonly MARGIN_MULTIPLIER_BY_SAMPLE_COUNT: Readonly<Record<number, number>> = {
        5: 6.7,
        6: 5.0,
        7: 4.7,
        8: 4.0,
        9: 3.9,
        10: 3.7,
    };

    public constructor(
        public readonly low: number,
        public readonly high: number,
        public readonly median: number,
        public readonly typicalSpread: number,
    ) {}

    /** Band of the values, or null below five samples or without any spread and no floor. */
    public static of(values: readonly number[], minimumSpread = 0): HabitRange | null {
        if (values.length < HabitStatus.REQUIRED_ENCOUNTERS) {
            return null;
        }
        const median = Statistics.getMedianOf(values);
        const typicalSpread = Math.max(HabitRange.getTypicalSpreadOf(values) ?? 0, minimumSpread);
        if (typicalSpread <= 0) {
            return null;
        }
        const marginMultiplier = HabitRange.getMarginMultiplierOf(values.length);

        return new HabitRange(
            median - marginMultiplier * typicalSpread,
            median + marginMultiplier * typicalSpread,
            median,
            typicalSpread,
        );
    }

    /** Signed distance outside the band: positive above, negative below, 0 inside. */
    public getExcess(value: number): number {
        if (value > this.high) {
            return value - this.high;
        }
        if (value < this.low) {
            return value - this.low;
        }

        return 0;
    }

    /** Distance from the median in typical-spread units; 0 when no spread is known. */
    public getRobustZScoreOf(value: number): number {
        if (this.typicalSpread <= 0) {
            return 0;
        }

        return (value - this.median) / this.typicalSpread;
    }

    public getShiftDirectionOf(value: number): ShiftDirection | null {
        if (value > this.high) {
            return ShiftDirection.Up;
        }
        if (value < this.low) {
            return ShiftDirection.Down;
        }

        return null;
    }

    public getWidth(): number {
        return this.high - this.low;
    }

    public isOutOfRange(value: number): boolean {
        return this.getExcess(value) !== 0;
    }

    public isOutOnSide(value: number, side: ShiftDirection): boolean {
        return side === ShiftDirection.Up ? value > this.high : value < this.low;
    }

    /** MAD zero falls back to the IQR; an identical history arms no band, avoiding
     * a zero-width band that would alert on the slightest change (e.g. 0 to 1 pause). */
    private static getTypicalSpreadOf(values: readonly number[]): number | null {
        const madSpread = HabitRange.MAD_TO_SIGMA_FACTOR * Statistics.getMadOf(values);
        if (madSpread > 0) {
            return madSpread;
        }
        const iqr = Statistics.getIqrOf(values);
        if (iqr <= 0) {
            return null;
        }

        return iqr / HabitRange.IQR_TO_SIGMA_FACTOR;
    }

    private static getMarginMultiplierOf(sampleCount: number): number {
        if (sampleCount >= HabitStatus.MAX_ENCOUNTERS) {
            return HabitRange.MARGIN_MULTIPLIER_BY_SAMPLE_COUNT[HabitStatus.MAX_ENCOUNTERS] as number;
        }

        return HabitRange.MARGIN_MULTIPLIER_BY_SAMPLE_COUNT[sampleCount] as number;
    }
}
