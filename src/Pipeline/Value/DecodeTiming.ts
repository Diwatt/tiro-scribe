/** DecodeTiming - the wall time of one ASR segment's transcribe call, split
 * between the encoder, the decoder and the whole call. */
export class DecodeTiming {
    public constructor(
        public readonly encodeMs: number,
        public readonly decodeMs: number,
        public readonly wallMs: number,
    ) {}
}
