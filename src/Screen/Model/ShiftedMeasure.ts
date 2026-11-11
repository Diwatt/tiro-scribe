import type { VoiceMeasureKind } from './VoiceMeasure';

/** Direction in which a measure moves away from the habit. */
export enum ShiftDirection {
    Down = 'down',
    Up = 'up',
}

/** One measure taking part in a joint shift. */
export class ShiftedMeasure {
    private constructor(
        public readonly kind: VoiceMeasureKind,
        public readonly direction: ShiftDirection,
    ) {}

    public static create(kind: VoiceMeasureKind, direction: ShiftDirection): ShiftedMeasure {
        return new ShiftedMeasure(kind, direction);
    }
}
