import { ProsodyMeasure } from './ProsodyMeasure';
import type { ProsodyMeasureFamily } from './ProsodyMeasureFamily';
import type { ProsodyMeasureKind } from './ProsodyMeasureKind';

/** Direction in which a measure moves away from the habit. */
export enum ShiftDirection {
    Down = 'down',
    Up = 'up',
}

/** One measure taking part in a simultaneous shift, with its acoustic family and direction. */
export class ShiftedMeasure {
    public readonly family: ProsodyMeasureFamily;

    public constructor(
        public readonly kind: ProsodyMeasureKind,
        public readonly direction: ShiftDirection,
    ) {
        this.family = ProsodyMeasure.getFamilyOf(kind);
    }
}
