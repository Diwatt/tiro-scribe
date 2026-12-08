import type { ShiftedMeasure } from './ShiftedMeasure';

/** Several measures leaving the habit together over the same encounters, without clinical reading. */
export class JointShift {
    public constructor(
        public readonly measures: readonly ShiftedMeasure[],
        public readonly nbEncounters: number,
    ) {}
}
