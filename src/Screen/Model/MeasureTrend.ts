/** How a measure has moved over the last encounters. */
export enum MeasureTrendKind {
    Above = 'above',
    Below = 'below',
    Falling = 'falling',
    Rising = 'rising',
}

/** Persistence of a shift: out of range for several encounters, or drifting steadily. */
export class MeasureTrend {
    public static readonly PERSISTENT_FROM = 2;

    private constructor(
        public readonly kind: MeasureTrendKind,
        public readonly nbEncounters: number,
    ) {}

    public static create(kind: MeasureTrendKind, nbEncounters: number): MeasureTrend {
        return new MeasureTrend(kind, nbEncounters);
    }

    public isPersistent(): boolean {
        return this.nbEncounters >= MeasureTrend.PERSISTENT_FROM;
    }
}
