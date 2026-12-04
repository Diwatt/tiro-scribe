/** Extracted speaker vector from audio (e.g. Sherpa-ONNX). */
export class SpeakerVector {
    public constructor(
        public readonly vector: number[],
        public readonly confidence: number,
    ) {}
}
