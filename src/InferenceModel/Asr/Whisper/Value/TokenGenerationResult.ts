import { TokenGenerationReport } from '../../Contract/Value/TokenGenerationReport';
import type { TokenGenerationProgress } from '../Decoding/TokenGenerationProgress';

/** The plain token outcome of one segment generation: ids, per-token
 * log-probabilities, the generation report and the encode/decode wall time,
 * as produced by TokenGenerator and consumed on the JS thread to build the
 * dated transcript. */
export class TokenGenerationResult {
    public constructor(
        public readonly tokenIds: readonly number[],
        public readonly tokenLogProbs: readonly number[],
        public readonly generation: TokenGenerationReport,
        public readonly isLoopBroken: boolean,
        public readonly encodeMs: number,
        public readonly decodeMs: number,
    ) {}

    /** Outcome of a generation cut short by a stuck token loop: one break, the
     * token count frozen before the repeated pattern was removed. */
    public static fromLoopBreak(
        progress: TokenGenerationProgress,
        encodeMs: number,
        decodeMs: number,
    ): TokenGenerationResult {
        return new TokenGenerationResult(
            progress.generatedTokens,
            progress.tokenLogProbs,
            new TokenGenerationReport(
                progress.nbTokensAtLoopBreak ?? progress.generatedTokens.length,
                progress.nbSpecialTokens,
                progress.nbDecodeSteps,
                true,
                1,
                progress.loopBreakMs,
            ),
            true,
            encodeMs,
            decodeMs,
        );
    }

    /** Outcome of a generation that ended on EOS or the token cap. */
    public static fromCompletedGeneration(
        progress: TokenGenerationProgress,
        nbMaxGeneratedTokens: number,
        encodeMs: number,
        decodeMs: number,
    ): TokenGenerationResult {
        return new TokenGenerationResult(
            progress.generatedTokens,
            progress.tokenLogProbs,
            new TokenGenerationReport(
                progress.generatedTokens.length,
                progress.nbSpecialTokens,
                progress.nbDecodeSteps,
                progress.generatedTokens.length >= nbMaxGeneratedTokens,
                0,
                null,
            ),
            false,
            encodeMs,
            decodeMs,
        );
    }
}
