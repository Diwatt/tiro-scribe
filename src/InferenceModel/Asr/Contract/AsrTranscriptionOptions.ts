/**
 * AsrTranscriptionOptions - per-call transcription request. language is the
 * imposed transcript language: the pipeline always hands the encounter's
 * language down, an engine never free-detects one (free detection is what
 * disqualified Parakeet on French content).
 */
export class AsrTranscriptionOptions {
    public constructor(public readonly language: string) {}
}
