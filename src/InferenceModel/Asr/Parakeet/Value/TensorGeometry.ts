/**
 * TensorGeometry - the shapes a Parakeet bundle declares: mel window and bins,
 * subsampling, frame length, sample rate and the decoder state and hidden
 * size. The encoder frame count and the mel envelope follow from them.
 */
export class TensorGeometry {
    public readonly nbEncoderFrames: number;
    public readonly melEnvelopeMs: number;

    public constructor(
        public readonly numDecoderLayers: number,
        public readonly decoderHiddenSize: number,
        public readonly subsamplingFactor: number,
        public readonly frameMs: number,
        public readonly melWindowFrames: number,
        public readonly numMelBins: number,
        public readonly sampleRateHz: number,
    ) {
        this.nbEncoderFrames = Math.floor(melWindowFrames / subsamplingFactor);
        this.melEnvelopeMs = Math.floor((melWindowFrames * frameMs) / subsamplingFactor);
    }
}
