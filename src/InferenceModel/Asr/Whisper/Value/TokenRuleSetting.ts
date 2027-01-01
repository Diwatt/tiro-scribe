/**
 * TokenRuleSetting - the special-token ids and suppression lists a Whisper
 * decode pass honors: the text/timestamp boundary, the timestamp cap and the
 * ids withheld from the scores.
 */
export class TokenRuleSetting {
    public constructor(
        public readonly eosId: number,
        public readonly noTimestampsId: number,
        public readonly timestampBeginId: number,
        public readonly maxInitialTimestampIndex: number,
        public readonly suppressTokens: readonly number[],
        public readonly beginSuppressTokens: readonly number[],
    ) {}

    /** A copy holding the handed suppression list instead of the current one. */
    public withSuppressTokens(suppressTokens: readonly number[]): TokenRuleSetting {
        return new TokenRuleSetting(
            this.eosId,
            this.noTimestampsId,
            this.timestampBeginId,
            this.maxInitialTimestampIndex,
            suppressTokens,
            this.beginSuppressTokens,
        );
    }
}
