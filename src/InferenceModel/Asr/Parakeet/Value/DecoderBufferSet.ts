/**
 * DecoderBufferSet - the JS-side memory one Parakeet decoder step feeds to and
 * reads back from its tensors: the token input, the prediction and next-state
 * copies and the zero source both states reset to.
 */
export class DecoderBufferSet {
    public constructor(
        public readonly token: BigInt64Array,
        public readonly prediction: Float32Array,
        public readonly hiddenNext: Float32Array,
        public readonly cellNext: Float32Array,
        public readonly zeros: Float32Array,
    ) {}
}
