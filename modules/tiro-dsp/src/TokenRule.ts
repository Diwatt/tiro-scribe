/** Raw Whisper token-rule configuration read from the model's own files. */
export class TokenRule {
    public constructor(
        public readonly eosId: number,
        public readonly noTimestampsId: number,
        public readonly timestampBeginId: number,
        public readonly maxInitialTimestampIndex: number,
        public readonly suppressTokens: readonly number[],
        public readonly beginSuppressTokens: readonly number[],
    ) {}
}
