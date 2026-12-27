import type { VoiceHistoryMeasureDisplay } from '@/Screen/Display';

/** The y-scale of one voice-history chart: the plotted values and the habit
 * band, with a small margin so the dots never touch the frame. */
export class VoiceHistoryChartGeometry {
    public static readonly PADDING = 18;

    public constructor(
        public readonly min: number,
        public readonly max: number,
        public readonly axisValue: number,
    ) {}

    public static of(measure: VoiceHistoryMeasureDisplay): VoiceHistoryChartGeometry {
        const candidates = measure.points
            .map((point) => point.value)
            .filter((value): value is number => value !== null);
        if (measure.habitLow !== null) {
            candidates.push(measure.habitLow);
        }
        if (measure.habitHigh !== null) {
            candidates.push(measure.habitHigh);
        }
        if (candidates.length === 0) {
            return new VoiceHistoryChartGeometry(0, 1, 0.5);
        }
        const minValue = Math.min(...candidates);
        const maxValue = Math.max(...candidates);
        const span = maxValue - minValue;
        const padding = span > 0 ? span * 0.15 : 1;
        const axisValue = measure.getAxisValueOf(minValue, maxValue);

        return new VoiceHistoryChartGeometry(minValue - padding, maxValue + padding, axisValue);
    }

    public getXOf(index: number, nbPoints: number, width: number): number {
        if (nbPoints <= 1) {
            return width / 2;
        }
        const usable = width - VoiceHistoryChartGeometry.PADDING * 2;

        return VoiceHistoryChartGeometry.PADDING + (index * usable) / (nbPoints - 1);
    }

    public getYOf(value: number, height: number): number {
        const span = this.max - this.min;
        const usable = height - VoiceHistoryChartGeometry.PADDING * 2;

        return height - VoiceHistoryChartGeometry.PADDING - ((value - this.min) / span) * usable;
    }
}
