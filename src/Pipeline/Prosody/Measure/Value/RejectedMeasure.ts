/** Why a value was discarded: outside the physiological limits of speech. */
export enum RejectedMeasureKind {
    ArticulationRate = 'articulationRate',
    Pause = 'pause',
    Pitch = 'pitch',
}

/** A value removed by quality control (likely measurement error), never shown as a result. */
export class RejectedMeasure {
    public constructor(
        public readonly kind: RejectedMeasureKind,
        public readonly value: number,
        public readonly durationMs: number = 0,
        public readonly time: string = '',
    ) {}

    public static getTimeLabelOf(timeMs: number): string {
        const minutes = Math.floor(timeMs / 60_000);
        const seconds = Math.floor((timeMs % 60_000) / 1000);

        return `${minutes}:${seconds.toString().padStart(2, '0')}`;
    }
}
