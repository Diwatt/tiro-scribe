/**
 * TdtDecodingSetting - the token ids and step rules the TDT greedy loop reads:
 * the vocabulary size, its special ids, the duration classes and the symbol
 * cap of one frame. The duration class count follows the declared durations.
 */
export class TdtDecodingSetting {
    public readonly nbDurationClasses: number;

    public constructor(
        public readonly vocabSize: number,
        public readonly blankTokenId: number,
        public readonly decoderStartTokenId: number,
        public readonly padTokenId: number,
        public readonly eosTokenId: number,
        public readonly durations: readonly number[],
        public readonly maxSymbolsPerStep: number,
    ) {
        this.nbDurationClasses = durations.length;
    }
}
