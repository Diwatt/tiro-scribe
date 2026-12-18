import { TokenGenerationResult } from '../Value/TokenGenerationResult';
import type { WhisperModelSetting } from '../Value/WhisperModelSetting';
import type { WhisperDecoder } from '../WhisperDecoder';
import type { WhisperEncoder } from '../WhisperEncoder';
import type { NextTokenPicker } from './NextTokenPicker';
import { TimestampsMode } from './TimestampGrammar';
import { TokenGenerationProgress } from './TokenGenerationProgress';
import { WhisperTranscriber } from '../WhisperTranscriber';

/**
 * TokenGenerator – The prime+decode loop of one segment: encode the waveform,
 * memorize the encodings in the decoder program, prime the prompt (its final
 * step emits the first generated token), then step until EOS, the memory cap
 * or a stuck loop cut back to one pattern occurrence. Every machine operation
 * awaits the native worker thread (executeAsync), so the JS thread stays
 * responsive for the whole segment. The token choice itself belongs to
 * NextTokenPicker; this class owns the loop and its guards only.
 */
export class TokenGenerator {
    /** How many trailing tokens the stuck-loop check reviews. */
    public static readonly TOKEN_LOOP_REVIEW_TOKENS = 32;
    /** A tail of this many tokens or fewer is never checked. */
    public static readonly TOKEN_LOOP_MIN_TOKENS = 32;
    public static readonly TOKEN_LOOP_COMPRESSION_RATIO = 5;
    /** One timestamp token spans 20 ms of the segment. */
    public static readonly MS_PER_TIMESTAMP_TOKEN = WhisperTranscriber.MS_PER_TIMESTAMP;

    public constructor(
        private readonly encoder: WhisperEncoder,
        private readonly decoder: WhisperDecoder,
        private readonly modelSettings: WhisperModelSetting,
        private readonly picker: NextTokenPicker,
    ) {}

    public async generate(
        waveform: Float32Array,
        prompt: readonly number[],
        nbMaxGeneratedTokens: number,
    ): Promise<TokenGenerationResult> {
        const progress = new TokenGenerationProgress(this.modelSettings);
        const encodeMs = await this.encodeAndPrepareDecoding(waveform);
        const decodeStartedAtMs = Date.now();
        await this.primePrompt(prompt, progress);
        await this.decodeUntilEndOrLoopBreak(prompt.length, nbMaxGeneratedTokens, progress);
        const decodeMs = Date.now() - decodeStartedAtMs;

        return this.buildResult(progress, encodeMs, decodeMs, nbMaxGeneratedTokens);
    }

    private async encodeAndPrepareDecoding(waveform: Float32Array): Promise<number> {
        const encodeStartedAtMs = Date.now();
        const encodings = await this.encoder.encode(waveform);
        const encodeMs = Date.now() - encodeStartedAtMs;
        await this.decoder.prepareDecoding(encodings);

        return encodeMs;
    }

    /** Feeds the prompt tokens one by one: every step but the last only
     * primes the decoder memory, the final step emits the first token. */
    private async primePrompt(prompt: readonly number[], progress: TokenGenerationProgress): Promise<void> {
        for (let position = 0; position < prompt.length; position++) {
            const promptToken = prompt[position] ?? 0;
            const picked = this.picker.decideNextToken(
                await this.decoder.computeNextTokenScoreVector(promptToken, position),
                progress.generatedTokens,
                true,
                TimestampsMode.WithTimestamps,
            );
            progress.countDecodeStep();
            if (position + 1 < prompt.length) {
                continue;
            }
            progress.addGeneratedToken(picked.token, picked.logProbability);
        }
    }

    private async decodeUntilEndOrLoopBreak(
        startPosition: number,
        nbMaxGeneratedTokens: number,
        progress: TokenGenerationProgress,
    ): Promise<void> {
        let position = startPosition;
        while (progress.generatedTokens.length < nbMaxGeneratedTokens) {
            if (progress.lastToken === this.modelSettings.eosId) {
                break;
            }
            if (this.isStuckTokenLoop(progress.generatedTokens)) {
                progress.markLoopBroken(this.getLastTimestampMs(progress.generatedTokens));
                this.cutRepeatedTokenPattern(progress.generatedTokens, progress.tokenLogProbs);

                return;
            }
            const picked = this.picker.decideNextToken(
                await this.decoder.computeNextTokenScoreVector(progress.lastToken as number, position),
                progress.generatedTokens,
                false,
                TimestampsMode.WithTimestamps,
            );
            progress.countDecodeStep();
            progress.addGeneratedToken(picked.token, picked.logProbability);
            position += 1;
        }
    }

    private buildResult(
        progress: TokenGenerationProgress,
        encodeMs: number,
        decodeMs: number,
        nbMaxGeneratedTokens: number,
    ): TokenGenerationResult {
        if (progress.isLoopBroken) {
            return new TokenGenerationResult(
                progress.generatedTokens,
                progress.tokenLogProbs,
                progress.nbTokensAtLoopBreak as number,
                progress.nbSpecialTokens,
                progress.nbDecodeSteps,
                true,
                1,
                progress.loopBreakMs,
                true,
                encodeMs,
                decodeMs,
            );
        }

        return new TokenGenerationResult(
            progress.generatedTokens,
            progress.tokenLogProbs,
            progress.generatedTokens.length,
            progress.nbSpecialTokens,
            progress.nbDecodeSteps,
            progress.generatedTokens.length >= nbMaxGeneratedTokens,
            0,
            null,
            false,
            encodeMs,
            decodeMs,
        );
    }

    /** A tail that keeps reusing the same few tokens is going in circles: the
     * distinct-token ratio collapses toward 1 while speech stays diverse. */
    private isStuckTokenLoop(generatedTail: readonly number[]): boolean {
        if (generatedTail.length < TokenGenerator.TOKEN_LOOP_MIN_TOKENS) {
            return false;
        }
        const recentTokens = generatedTail.slice(-TokenGenerator.TOKEN_LOOP_REVIEW_TOKENS);

        return recentTokens.length / new Set(recentTokens).size > TokenGenerator.TOKEN_LOOP_COMPRESSION_RATIO;
    }

    /** Segment time of the last emitted timestamp: where the loop was cut. */
    private getLastTimestampMs(generatedTail: readonly number[]): number | null {
        for (let index = generatedTail.length - 1; index >= 0; index--) {
            const token = generatedTail[index];
            if (token !== undefined && token >= this.modelSettings.timestampBeginId) {
                return (token - this.modelSettings.timestampBeginId) * TokenGenerator.MS_PER_TIMESTAMP_TOKEN;
            }
        }

        return null;
    }

    private isRepeatingTokenBlock(tail: readonly number[], period: number, nbRepetitions: number): boolean {
        const nbRequiredTokens = period * nbRepetitions;
        if (tail.length < nbRequiredTokens) {
            return false;
        }
        for (let offset = 0; offset < period; offset++) {
            const referenceToken = tail[tail.length - 1 - offset];
            for (let repetition = 1; repetition < nbRepetitions; repetition++) {
                if (tail[tail.length - 1 - offset - repetition * period] !== referenceToken) {
                    return false;
                }
            }
        }

        return true;
    }

    /** The trailing token period repeated back to back the most, or null when
     * the tail is not clearly periodic. */
    private getLoopPeriodAtTail(tail: readonly number[]): number | null {
        let bestPeriod: number | null = null;
        let bestRepetitions = 1;
        for (let period = 1; period <= TokenGenerator.TOKEN_LOOP_REVIEW_TOKENS / 2; period++) {
            let repetitions = 1;
            while (this.isRepeatingTokenBlock(tail, period, repetitions + 1)) {
                repetitions += 1;
            }
            if (repetitions > bestRepetitions) {
                bestRepetitions = repetitions;
                bestPeriod = period;
            }
        }

        return bestPeriod;
    }

    /** Keeps one occurrence of the repeated pattern: the loop copies leave
     * the transcript, the text before the loop stays readable. A loop without
     * a clean period keeps its text as is (still flagged low confidence). */
    private cutRepeatedTokenPattern(tail: number[], tailLogProbs: number[]): void {
        const period = this.getLoopPeriodAtTail(tail);
        if (period === null) {
            return;
        }
        let nbRepetitions = 1;
        while (this.isRepeatingTokenBlock(tail, period, nbRepetitions + 1)) {
            nbRepetitions += 1;
        }
        const nbDroppedTokens = period * (nbRepetitions - 1);
        tail.length -= nbDroppedTokens;
        tailLogProbs.length -= nbDroppedTokens;
    }
}
