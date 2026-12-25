/**
 * AudioCutterTuning - the engine-profile cut tuning: how far back the energy
 * search looks, the consecutive unvoiced frames that qualify a micro-pause and
 * the trailing silence a phrase keeps before the next run.
 */
export class AudioCutterTuning {
    public constructor(
        public readonly energySearchMs: number,
        public readonly microPauseMinFrames: number,
        public readonly tailPaddingMs: number,
    ) {}
}
