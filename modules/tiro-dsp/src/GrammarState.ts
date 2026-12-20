/** Where a Whisper decode stands for the next-token rules: five scalars. */
export class GrammarState {
    public constructor(
        public readonly lastIsTimestamp: boolean,
        public readonly penultimateIsTimestamp: boolean,
        public readonly lastTimestampId: number,
        public readonly isFirstGeneratedStep: boolean,
        public readonly hasTimestamps: boolean,
    ) {}
}
