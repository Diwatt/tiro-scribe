/** Frame levels of one encounter split by role: voiced speech and out-of-speech noise, in dBFS. */
export class EncounterSignalMeasurement {
    public constructor(
        public readonly speechLevelsDbfs: readonly number[],
        public readonly noiseLevelsDbfs: readonly number[],
    ) {}
}
