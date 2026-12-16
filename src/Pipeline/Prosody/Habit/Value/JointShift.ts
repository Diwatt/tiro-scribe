import type { ProsodyMeasure } from '../../Measure/Value/ProsodyMeasure';
import { MeasureTrendKind } from './MeasureTrend';
import { ShiftDirection, ShiftedMeasure } from './ShiftedMeasure';

/**
 * JointShift - persistent measures from at least two distinct acoustic groups,
 * whatever their direction. Independent groups stop mechanically coupled
 * measures (e.g. pace and pauses) from counting twice.
 */
export class JointShift {
    public constructor(
        public readonly measures: readonly ShiftedMeasure[],
        public readonly nbGroups: number,
    ) {}

    public static fromMeasures(measures: readonly ProsodyMeasure[]): JointShift | null {
        const shiftedMeasures: ShiftedMeasure[] = [];
        for (const measure of measures) {
            const trend = measure.trend;
            if (trend === null) {
                continue;
            }
            const direction = trend.kind === MeasureTrendKind.Above ? ShiftDirection.Up : ShiftDirection.Down;
            shiftedMeasures.push(new ShiftedMeasure(measure.kind, direction));
        }

        return JointShift.fromShiftedMeasures(shiftedMeasures);
    }

    public static fromShiftedMeasures(measures: readonly ShiftedMeasure[]): JointShift | null {
        const groups = new Set(measures.map((shifted) => shifted.group));
        if (groups.size < 2) {
            return null;
        }

        return new JointShift(measures, groups.size);
    }
}
