import { ProsodyMeasure } from '../../Measure/Value/ProsodyMeasure';
import type { ProsodyMeasureFamily } from '../../Measure/Value/ProsodyMeasureFamily';
import type { ProsodyMeasureKind } from '../../Measure/Value/ProsodyMeasureKind';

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
