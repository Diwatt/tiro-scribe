/** IntensityMeasure - the energy of a turn: its average level and dispersion in decibels. */
export class IntensityMeasure {
    public constructor(
        public readonly averageDbfs: number,
        public readonly dispersionDb: number,
    ) {}
}
