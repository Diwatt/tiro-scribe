/** Extracted voiceprint from audio (e.g. Sherpa-ONNX): one unit-length CAM++
 * vector and the confidence the extraction measured on it. */
export class Voiceprint {
    public constructor(
        public readonly vector: number[],
        public readonly confidence: number,
    ) {}
}
