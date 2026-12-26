/** Outcome of the bounded TDT loop of one segment: emitted tokens with their
 * encoder frames, step count and the encode/decode wall time split. */
export class TdtDecodeResult {
    public constructor(
        public readonly tokenIds: readonly number[],
        public readonly frameIndexes: readonly number[],
        public readonly nbSteps: number,
        public readonly encodeMs: number,
        public readonly decodeMs: number,
    ) {}
}
