/** The measured encounter acoustic quality: speech level, silence floor and their gap in dB. */
export class EncounterSignalToNoiseReading {
    public readonly signalToNoiseDb: number;

    public constructor(
        public readonly speechLevelDbfs: number,
        public readonly noiseFloorDbfs: number,
    ) {
        this.signalToNoiseDb = speechLevelDbfs - noiseFloorDbfs;
    }
}
