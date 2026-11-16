/**
 * GrammarState - the five scalars the in-graph policy (decode_step_policy)
 * reads before each choice, derived from the generated tokens exactly like the
 * reference processors: with fewer than two generated tokens the penultimate
 * one counts as a timestamp, so a single leading timestamp is a CLOSED segment
 * and text follows.
 */
export class GrammarState {
    public constructor(
        public readonly lastIsTimestamp: boolean,
        public readonly penultimateIsTimestamp: boolean,
        public readonly lastTimestampId: number,
        public readonly isFirstStep: boolean,
        public readonly timestampsMode: boolean,
    ) {}

    /** The five values in graph order, ready for the i64 [5] policy input. */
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
