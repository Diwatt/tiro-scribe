/** Why a value was discarded: outside the physiological limits of speech. */
export enum RejectedMeasureKind {
    Pace = 'pace',
    Pause = 'pause',
    Pitch = 'pitch',
}

/** A value removed by quality control (likely measurement error), never shown as a result. */
export class RejectedMeasure {
    private constructor(
        public readonly kind: RejectedMeasureKind,
        public readonly value: number,
        public readonly durationMs: number,
        public readonly time: string,
    ) {}

    public static create(kind: RejectedMeasureKind, value: number, durationMs = 0, time = ''): RejectedMeasure {
        return new RejectedMeasure(kind, value, durationMs, time);
    }
}
