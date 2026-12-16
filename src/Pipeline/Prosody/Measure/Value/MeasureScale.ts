/** The display range of one voice measure, in the measure's own unit. */
export class MeasureScale {
    public constructor(
        public readonly min: number,
        public readonly max: number,
    ) {}

    public static fromArticulationValues(
        values: readonly number[],
        padding: number,
        minScaleMax: number,
    ): MeasureScale {
        if (values.length === 0) {
            return new MeasureScale(0, minScaleMax);
        }
        const padded = Math.ceil(Math.max(...values) + padding);

        return new MeasureScale(0, Math.max(minScaleMax, padded));
    }

    public static fromIntensityValues(values: readonly number[], padding: number): MeasureScale {
        if (values.length === 0) {
            return new MeasureScale(0, 1);
        }

        return new MeasureScale(
            Math.floor(Math.min(...values) - padding),
            Math.ceil(Math.max(...values) + padding),
        );
    }

    public static fromPitchValues(values: readonly number[], padding: number): MeasureScale {
        if (values.length === 0) {
            return new MeasureScale(0, 1);
        }

        return new MeasureScale(
            Math.max(0, Math.floor(Math.min(...values) - padding)),
            Math.ceil(Math.max(...values) + padding),
        );
    }
}
