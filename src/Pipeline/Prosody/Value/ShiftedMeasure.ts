import type { ProsodyMeasureKind } from './ProsodyMeasureKind';

/** Direction in which a measure moves away from the habit. */
export enum ShiftDirection {
    Down = 'down',
    Up = 'up',
}

/** One measure taking part in a simultaneous shift. */
export class ShiftedMeasure {
    public constructor(
        public readonly kind: ProsodyMeasureKind,
        public readonly direction: ShiftDirection,
    ) {}
}
