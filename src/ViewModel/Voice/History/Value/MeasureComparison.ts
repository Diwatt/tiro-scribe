import type { ProsodyMeasureKind, ShiftDirection } from '@/Pipeline';

/** One measure of the read encounter next to the earlier ones; no direction when it stays close to them. */
export class MeasureComparison {
    public constructor(
        public readonly kind: ProsodyMeasureKind,
        public readonly value: number,
        /** The median of the earlier values. */
        public readonly usualValue: number,
        public readonly direction: ShiftDirection | null,
        /** Distance to the median, only meant to rank the differences. */
        public readonly gap: number,
        /** How many encounters in a row stand out on the same side, this one included. */
        public readonly nbEncounters: number,
    ) {}
}
