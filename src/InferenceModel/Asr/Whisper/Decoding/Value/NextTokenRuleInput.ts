/**
 * NextTokenRuleInput - the five scalars describing where a Whisper decode
 * stands for the next-token rules, derived from the generated tokens like the
 * reference processors. The next-token picker (C++) consumes the same five.
 */
export class NextTokenRuleInput {
    public constructor(
        public readonly lastIsTimestamp: boolean,
        public readonly penultimateIsTimestamp: boolean,
        public readonly lastTimestampId: number,
        public readonly isFirstStep: boolean,
        public readonly timestampsMode: boolean,
    ) {}

    /** The five values in export order, as the i64 [5] vector the fixtures
     * and the C++ picker consume. */
    public toTensorInput(): BigInt64Array {
        return new BigInt64Array([
            this.lastIsTimestamp ? 1n : 0n,
            this.penultimateIsTimestamp ? 1n : 0n,
            BigInt(this.lastTimestampId),
            this.isFirstStep ? 1n : 0n,
            this.timestampsMode ? 1n : 0n,
        ]);
    }
}
