/** DecodeEmission - what one ASR segment decode emitted: its decode steps and
 * the tokens they produced, special tokens included. */
export class DecodeEmission {
    public constructor(
        public readonly nbDecodeSteps: number,
        public readonly nbGeneratedTokens: number,
        public readonly nbSpecialTokens: number,
    ) {}
}
