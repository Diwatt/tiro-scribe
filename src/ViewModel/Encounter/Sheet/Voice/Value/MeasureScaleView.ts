import type { ProsodyMeasureKind } from '@/Pipeline';

/** This encounter among the previous ones on one fixed scale: every position
 * runs from 0 (low end) to 1 (high end), never a figure. */
export class MeasureScaleView {
    public constructor(
        public readonly kind: ProsodyMeasureKind,
        public readonly name: string,
        public readonly lowLabel: string,
        public readonly highLabel: string,
        public readonly accessibilityLabel: string,
        public readonly position: number,
        public readonly previousPositions: readonly number[],
    ) {}
}
