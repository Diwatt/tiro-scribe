/** Emitted tokens with their encoder frames and the number of TDT loop
 * iterations the bounded loop ran. */
export class TdtLoopResult {
    public constructor(
        public readonly tokenIds: readonly number[],
        public readonly frameIndexes: readonly number[],
        public readonly nbSteps: number,
    ) {}
}
