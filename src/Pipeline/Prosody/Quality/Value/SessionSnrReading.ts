/** Session acoustic quality: speech level, noise floor and their gap, null when unmeasurable. */
export class SessionSnrReading {
    public constructor(
        public readonly snrDb: number | null,
        public readonly speechLevelDbfs: number | null,
        public readonly noiseFloorDbfs: number | null,
    ) {}

    public static none(): SessionSnrReading {
        return new SessionSnrReading(null, null, null);
    }
}
