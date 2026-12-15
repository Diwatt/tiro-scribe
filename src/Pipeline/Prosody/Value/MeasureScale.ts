/** The display range of one voice measure, in the measure's own unit. */
export class MeasureScale {
    public constructor(
        public readonly min: number,
        public readonly max: number,
    ) {}
}
