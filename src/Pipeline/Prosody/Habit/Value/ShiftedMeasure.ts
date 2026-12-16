import { ProsodyMeasure } from '../../Measure/Value/ProsodyMeasure';
import type { ProsodyMeasureGroup } from '../../Measure/Value/ProsodyMeasureGroup';
import type { ProsodyMeasureKind } from '../../Measure/Value/ProsodyMeasureKind';

/** Direction in which a measure moves away from the habit. */
export enum ShiftDirection {
    Down = 'down',
    Up = 'up',
}

/** One measure taking part in a simultaneous shift, with its acoustic group and direction. */
export class ShiftedMeasure {
    public readonly group: ProsodyMeasureGroup;

    public constructor(
        public readonly kind: ProsodyMeasureKind,
        public readonly direction: ShiftDirection,
    ) {
        this.group = ProsodyMeasure.getGroupOf(kind);
    }
}
