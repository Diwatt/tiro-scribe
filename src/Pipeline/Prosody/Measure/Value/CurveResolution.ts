/**
 * CurveResolution - how the encounter curves are drawn: the width of a pitch and
 * an articulation bin, the least articulation scale maximum, and the padding a
 * curve keeps on its articulation and on both axes.
 */
export class CurveResolution {
    public constructor(
        public readonly pitchBinMs: number,
        public readonly articulationBinMs: number,
        public readonly minArticulationScaleMax: number,
        public readonly articulationPadding: number,
        public readonly trackPadding: number,
    ) {}
}
