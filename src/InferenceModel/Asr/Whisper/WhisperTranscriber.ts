import { SpeechSegment } from '../Transcript/SpeechSegment';
import { TailLoopGuard } from './TailLoopGuard';
import type { TokenGenerationResult } from './Value/TokenGenerationResult';
import type { WhisperModelSetting } from './Value/WhisperModelSetting';
import { WhisperTranscriptionResult } from './Value/WhisperTranscriptionResult';
import type { WhisperTokenDecoder } from './WhisperTokenDecoder';

/**
 * WhisperTranscriber – Turns the tokens one segment generated into dated
 * transcript segments: cuts the stream at the timestamp tokens, decodes the
 * text with the model's tokenizer, and rates each segment with the mean
 * token probability the model measured for its words.
 */
export class WhisperTranscriber {
    public static readonly SEGMENT_MS = 30_000;
    /** One timestamp token spans 20 ms of the segment. */
    public static readonly MS_PER_TIMESTAMP = 20;

    private readonly tailLoopGuard = new TailLoopGuard();

    public constructor(
        private readonly textDecoder: WhisperTokenDecoder,
        private readonly modelSettings: WhisperModelSetting,
    ) {}

    /** Builds the dated transcript of one segment from its generated tokens. */
    public buildTranscription(generated: TokenGenerationResult): WhisperTranscriptionResult {
        const segments = this.segmentsFromTokens(generated.tokenIds, generated.tokenLogProbs, generated.isLoopBroken);
        const suspectedBreakMs = generated.isLoopBroken ? null : this.tailLoopGuard.flagSuspectedTailLoop(segments);

        return new WhisperTranscriptionResult(
            segments,
            generated.nbGeneratedTokens,
            generated.nbSpecialTokens,
            generated.nbDecodeSteps,
            generated.isTruncated || suspectedBreakMs !== null,
            generated.nbLoopBreaks + (suspectedBreakMs !== null ? 1 : 0),
            generated.loopBreakMs ?? suspectedBreakMs,
            generated.tokenIds,
            generated.encodeMs,
            generated.decodeMs,
        );
    }

    /** Cuts the generated tokens into dated segments: text framed by a closed
     * timestamp pair is one segment; trailing text under an unclosed timestamp
     * closes at the segment length (nothing is dropped). A broken loop marks
     * the segment holding the kept pattern with a low confidence. */
    private segmentsFromTokens(
        tokens: readonly number[],
        tokenLogProbs: readonly number[],
        isLoopBroken: boolean,
    ): SpeechSegment[] {
        const segments: SpeechSegment[] = [];
        let startMs: number | null = null;
        const textTokens: number[] = [];
        const textLogProbs: number[] = [];

        for (let index = 0; index < tokens.length; index++) {
            const token = tokens[index];
            if (token === this.modelSettings.eosId) {
                break;
            }
            if (token !== undefined && token >= this.modelSettings.timestampBeginId) {
                const endMs = (token - this.modelSettings.timestampBeginId) * WhisperTranscriber.MS_PER_TIMESTAMP;
                this.appendSegment(segments, startMs, endMs, textTokens, textLogProbs, false);
                startMs = endMs;
                continue;
            }
            if (startMs == null) {
                startMs = 0;
            }
            textTokens.push(token ?? 0);
            textLogProbs.push(tokenLogProbs[index] ?? 0);
        }

        this.appendSegment(segments, startMs, WhisperTranscriber.SEGMENT_MS, textTokens, textLogProbs, isLoopBroken);

        return segments;
    }

    private appendSegment(
        segments: SpeechSegment[],
        startMs: number | null,
        endMs: number,
        textTokens: number[],
        textLogProbs: number[],
        isLoopBrokenTail: boolean,
    ): void {
        if (startMs == null || textTokens.length === 0) {
            return;
        }
        segments.push(
            new SpeechSegment(
                startMs,
                endMs,
                this.textDecoder.decode(textTokens),
                this.getConfidenceOf(textLogProbs, isLoopBrokenTail),
            ),
        );
        textTokens.length = 0;
        textLogProbs.length = 0;
    }

    /** Mean log-probability of the segment's tokens, mapped to [0, 1]; a
     * broken loop forces the low confidence instead. */
    private getConfidenceOf(textLogProbs: readonly number[], isLoopBrokenTail: boolean): number {
        if (isLoopBrokenTail) {
            return TailLoopGuard.LOOP_BREAK_CONFIDENCE;
        }
        let totalLogProbability = 0;
        for (const logProbability of textLogProbs) {
            totalLogProbability += logProbability;
        }

        return Math.exp(totalLogProbability / textLogProbs.length);
    }
}
