import type { ShiftedMeasure } from './ShiftedMeasure';

/** Several measures leaving the habit together over the same encounters, without clinical reading. */
export class JointShift {
    private constructor(
        public readonly measures: ReadonlyArray<ShiftedMeasure>,
        public readonly nbEncounters: number,
    ) {}

    public static create(measures: ReadonlyArray<ShiftedMeasure>, nbEncounters: number): JointShift {
        return new JointShift(measures, nbEncounters);
    }
}
