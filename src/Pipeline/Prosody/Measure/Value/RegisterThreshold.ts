/**
 * RegisterThreshold - the thresholds of the voice register cascade: the least
 * phonation time that carries a readable register, the pause share from which a
 * turn reads fragmented, and the activated and slow register bands.
 */
export class RegisterThreshold {
    public constructor(
        public readonly minRegistryPhonationMs: number,
        public readonly fragmentedPauseRatio: number,
        public readonly activatedMinArticulationRate: number,
        public readonly activatedMinPitchVariabilitySt: number,
        public readonly slowMaxArticulationRate: number,
        public readonly slowMaxPitchVariabilitySt: number,
        public readonly slowMinPauseRatio: number,
    ) {}
}
