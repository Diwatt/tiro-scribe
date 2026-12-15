import type { ShiftedMeasure } from './ShiftedMeasure';

/**
 * JointShift - persistent measures from at least two distinct acoustic families,
 * whatever their direction. Independent families stop mechanically coupled
 * measures (e.g. pace and pauses) from counting twice.
 */
export class JointShift {
    public constructor(
        public readonly measures: readonly ShiftedMeasure[],
        public readonly nbFamilies: number,
    ) {}
}
