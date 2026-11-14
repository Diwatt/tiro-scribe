/**
 * AudioPhraseWindow - one stored window of the open spoken phrase: its audio
 * samples and whether the voice log counted it as voiced. The split
 * point scans these candidates to pick the quietest cut frame.
 */
export class AudioPhraseWindow {
    public constructor(
        public readonly samples: Float32Array,
        public readonly isVoiced: boolean,
    ) {}
}
