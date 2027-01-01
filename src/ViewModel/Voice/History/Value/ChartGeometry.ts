import type { MeasureView } from './MeasureView';

/** The y-scale of one voice-history chart: the plotted values and the habit
 * band, with a small margin so the dots never touch the frame. */
export class ChartGeometry {
    public static readonly PADDING = 18;

    public constructor(
        public readonly min: number,
        public readonly max: number,
        public readonly axisValue: number,
    ) {}

    public static of(measure: MeasureView): ChartGeometry {
        const candidates = measure.points
            .map((point) => point.value)
            .filter((value): value is number => value !== null);
        if (measure.habit.low !== null) {
            candidates.push(measure.habit.low);
        }
        if (measure.habit.high !== null) {
            candidates.push(measure.habit.high);
        }
        if (candidates.length === 0) {
            return new ChartGeometry(0, 1, 0.5);
        }
        const minValue = Math.min(...candidates);
        const maxValue = Math.max(...candidates);
        const span = maxValue - minValue;
        const padding = span > 0 ? span * 0.15 : 1;
        const axisValue = measure.getAxisValue(minValue, maxValue);

        return new ChartGeometry(minValue - padding, maxValue + padding, axisValue);
    }

    public getX(index: number, nbPoints: number, width: number, padding = ChartGeometry.PADDING): number {
        if (nbPoints <= 1) {
            return width / 2;
        }
        const usable = width - padding * 2;

        return padding + (index * usable) / (nbPoints - 1);
    }

    public getY(value: number, height: number, padding = ChartGeometry.PADDING): number {
        const span = this.max - this.min;
        const usable = height - padding * 2;

        return height - padding - ((value - this.min) / span) * usable;
    }
}
