/**
 * PhysiologicalBound - the ranges a measured sample must fall in to be read: the
 * pitch band in hertz and the articulation rate band in syllables per second.
 */
export class PhysiologicalBound {
    public constructor(
        public readonly minPitchHz: number,
        public readonly maxPitchHz: number,
        public readonly minArticulationRate: number,
        public readonly maxArticulationRate: number,
    ) {}
}
