import { AsrException } from '@/Exception';
import { EventLoop } from '@/Util/EventLoop';
import { SpeechSegment } from '../Transcript/SpeechSegment';
import { TimestampsMode } from './Decoding/TimestampRules';
import type { NextTokenRules } from './Decoding/NextTokenRules';
import { WhisperModel } from './WhisperModel';
import type { WhisperModelSettings } from './WhisperModelSettings';
import { WhisperTranscriptionResult } from './WhisperTranscriptionResult';
import type { WhisperTokenDecoder } from './WhisperTokenDecoder';

/**
 * WhisperTranscriber – Turns one 30 s segment of speech into dated transcript
 * segments: it encodes the audio, then lets the model choose its next token
 * again and again until the transcript ends, the model memory is full or the
 * tail turns into a stuck loop. The token rules (grammar, mass gate,
 * suppressions, confidence) run in TypeScript in one pass over the raw scores
 * (NextTokenRules); this class drives the loop, re-cuts the stream into segments
 * at the timestamp tokens and applies the sequence-level loop guards. The
 * transcript language is imposed,
 * never guessed. Every segment carries the mean token probability the model
 * measured for its words; a broken loop is cut back to one occurrence of the
 * repeated pattern and its segment is marked with a low confidence. Natural
 * speech repetitions (hesitations, echoes) are never touched: the audit over
 * the 27 v3 podcast segments measured healthy tails at a distinct-token ratio
 * of at most 2.13 and the single real loop at 16 — the threshold sits far
 * from both. A second guard flags the dated piece whose text ends in a fast
 * run of one word (a loop the token ratio missed, its copies inside a diverse
 * tail): the piece is marked low confidence and the pipeline re-decodes its
 * audio once from its start.
 */
export class WhisperTranscriber {
    public static readonly SEGMENT_MS = 30_000;
    /** One timestamp token spans 20 ms of the segment. */
    public static readonly MS_PER_TIMESTAMP = 20;
    /** Loop guard: how many trailing tokens the stuck-loop check reviews. */
    public static readonly LOOP_REVIEW_TOKENS = 32;
    /** Loop guard: a tail of this many tokens or fewer is never checked. */
    public static readonly LOOP_MIN_TOKENS = WhisperTranscriber.LOOP_REVIEW_TOKENS;
    /** Loop guard: distinct-token ratio over the reviewed tail above which the
     * decode is a stuck loop and is cut. Healthy speech measured at most 2.13,
     * the real loop of the audit reached 16 — adjusted from data, keep an eye
     * on it when the clinical corpus lands. */
    public static readonly LOOP_COMPRESSION_RATIO = 5;
    /** Confidence forced on the segment holding a broken loop: the kept text
     * survived a stuck decode, it must never read as reliable. */
    public static readonly LOOP_BREAK_CONFIDENCE = 0.2;
    /** Piece-level loop guard: a piece whose text ends in this many repeats of
     * one word while its words-per-second exceed the piece loop density is a
     * decoder loop the token ratio missed (the copies sit inside a diverse
     * tail). Calibrated on the 14/12 E2E run: the two loop pieces ran at
     * 6.4–6.8 words/s, the four natural repeated tails stayed at or under 4.6 —
     * keep an eye on it when the clinical corpus lands. */
    public static readonly PIECE_LOOP_MIN_WORD_RUN = 4;
    public static readonly PIECE_LOOP_MIN_WORDS_PER_SECOND = 5.5;
    /** Longest stretch of synchronous decoding before the JS thread breathes. */
    public static readonly YIELD_BUDGET_MS = 16;

    private lastYieldAtMs = 0;

    public constructor(
        private readonly model: WhisperModel,
        private readonly textDecoder: WhisperTokenDecoder,
        private readonly modelSettings: WhisperModelSettings,
        private readonly tokenRules: NextTokenRules,
    ) {}

    /** Transcribes one 30 s segment into a dated transcript; the transcript
     * language is imposed, never guessed. Yields to the event loop during the
     * token loop so taps and renders are not starved for the whole segment. */
    public async transcribe(waveform: Float32Array, languageTag: string): Promise<WhisperTranscriptionResult> {
        this.validateWaveform(waveform);
        const generated = await this.generateTokens(waveform, languageTag);
        const segments = this.segmentsFromTokens(generated.tokenIds, generated.tokenLogProbs, generated.isLoopBroken);
        const suspectedBreakMs = generated.isLoopBroken ? null : this.flagSuspectedTailLoop(segments);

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

    private async generateTokens(
        waveform: Float32Array,
        languageTag: string,
    ): Promise<{
        tokenIds: readonly number[];
        tokenLogProbs: readonly number[];
        nbGeneratedTokens: number;
        nbSpecialTokens: number;
        nbDecodeSteps: number;
        isTruncated: boolean;
        nbLoopBreaks: number;
        loopBreakMs: number | null;
        isLoopBroken: boolean;
        encodeMs: number;
        decodeMs: number;
    }> {
        const prompt = this.modelSettings.buildTranscribePrompt(languageTag);
        // the model memory holds the prompt and the generated tail: its real
        // capacity, read from the loaded bundle, is the hard ceiling on tokens
        const nbMaxGeneratedTokens = this.model.getNbMemorySlots() - prompt.length;
        const generatedTail: number[] = [];
        const tailLogProbs: number[] = [];
        let nbSpecialTokens = 0;
        const encodeStartedAtMs = Date.now();
        this.lastYieldAtMs = encodeStartedAtMs;
        const encodings = this.model.encode(waveform);
        const encodeMs = Date.now() - encodeStartedAtMs;
        await this.yieldIfDue();
        const decodeStartedAtMs = Date.now();
        this.model.prepareDecoding(encodings);

        // prime the prompt; its final step emits the first generated token
        let nbDecodeSteps = 0;
        let lastGenerated: number | null = null;
        for (let position = 0; position < prompt.length; position++) {
            await this.yieldIfDue();
            const picked = this.tokenRules.decideNextToken(
                this.model.computeNextTokenScores(prompt[position], position),
                generatedTail,
                true,
                TimestampsMode.WithTimestamps,
            );
            nbDecodeSteps += 1;
            if (position + 1 < prompt.length) {
                continue;
            }
            lastGenerated = picked.token;
            generatedTail.push(picked.token);
            tailLogProbs.push(picked.logProbability);
            nbSpecialTokens += this.countAsSpecial(picked.token);
        }

        let position = prompt.length;
        while (generatedTail.length < nbMaxGeneratedTokens) {
            await this.yieldIfDue();
            if (lastGenerated === this.modelSettings.eosId) {
                break;
            }
            if (this.isStuckLoop(generatedTail)) {
                const nbEmittedTokens = generatedTail.length;
                const loopBreakMs = this.lastTimestampMs(generatedTail);
                this.cutRepeatedPattern(generatedTail, tailLogProbs);
                const decodeMs = Date.now() - decodeStartedAtMs;

                return {
                    tokenIds: generatedTail,
                    tokenLogProbs: tailLogProbs,
                    nbGeneratedTokens: nbEmittedTokens,
                    nbSpecialTokens,
                    nbDecodeSteps,
                    isTruncated: true,
                    nbLoopBreaks: 1,
                    loopBreakMs,
                    isLoopBroken: true,
                    encodeMs,
                    decodeMs,
                };
            }
            const picked = this.tokenRules.decideNextToken(
                this.model.computeNextTokenScores(lastGenerated as number, position),
                generatedTail,
                false,
                TimestampsMode.WithTimestamps,
            );
            nbDecodeSteps += 1;
            lastGenerated = picked.token;
            generatedTail.push(picked.token);
            tailLogProbs.push(picked.logProbability);
            nbSpecialTokens += this.countAsSpecial(picked.token);
            position += 1;
        }

        const decodeMs = Date.now() - decodeStartedAtMs;

        return {
            tokenIds: generatedTail,
            tokenLogProbs: tailLogProbs,
            nbGeneratedTokens: generatedTail.length,
            nbSpecialTokens,
            nbDecodeSteps,
            isTruncated: generatedTail.length >= nbMaxGeneratedTokens,
            nbLoopBreaks: 0,
            loopBreakMs: null,
            isLoopBroken: false,
            encodeMs,
            decodeMs,
        };
    }

    /** Breathes when the synchronous stretch since the last yield exceeds the budget. */
    private async yieldIfDue(): Promise<void> {
        if (Date.now() - this.lastYieldAtMs >= WhisperTranscriber.YIELD_BUDGET_MS) {
            await EventLoop.yield();
            this.lastYieldAtMs = Date.now();
        }
    }

    /** One when the emitted token is a Whisper special (prompt-family id:
     * sot, language, task, markers — never expected mid-transcript). Timestamps
     * sit above the marker id and are not counted. */
    private countAsSpecial(token: number): number {
        return token >= this.modelSettings.sotId && token <= this.modelSettings.noTimestampsId ? 1 : 0;
    }

    /** A tail that keeps reusing the same few tokens is going in circles: the
     * distinct-token ratio collapses toward 1 while speech stays diverse. */
    private isStuckLoop(generatedTail: readonly number[]): boolean {
        if (generatedTail.length < WhisperTranscriber.LOOP_MIN_TOKENS) {
            return false;
        }
        const recent = generatedTail.slice(-WhisperTranscriber.LOOP_REVIEW_TOKENS);

        return recent.length / new Set(recent).size > WhisperTranscriber.LOOP_COMPRESSION_RATIO;
    }

    /** Flags the dated piece whose text ends in a fast run of one word: a
     * decoder loop the token-ratio rule missed, its copies sitting inside a
     * diverse tail. The text stays as is — the AsrStep retry replaces the turns
     * from the piece's start, and a retry that loops itself keeps this first
     * pass, now marked low confidence. */
    private flagSuspectedTailLoop(segments: SpeechSegment[]): number | null {
        for (let index = 0; index < segments.length; index++) {
            if (!this.isSuspectedTailLoop(segments[index])) {
                continue;
            }
            segments[index] = new SpeechSegment(
                segments[index].startMs,
                segments[index].endMs,
                segments[index].text,
                WhisperTranscriber.LOOP_BREAK_CONFIDENCE,
            );

            return segments[index].startMs;
        }

        return null;
    }

    private isSuspectedTailLoop(segment: SpeechSegment): boolean {
        const words = this.getWords(segment.text);
        const seconds = (segment.endMs - segment.startMs) / 1000;

        return (
            this.tailRun(words) >= WhisperTranscriber.PIECE_LOOP_MIN_WORD_RUN &&
            seconds > 0 &&
            words.length / seconds >= WhisperTranscriber.PIECE_LOOP_MIN_WORDS_PER_SECOND
        );
    }

    /** The consecutive repeats of the last word at the end of the piece. */
    private tailRun(words: readonly string[]): number {
        if (words.length === 0) {
            return 0;
        }
        const lastWord = words[words.length - 1];
        let run = 0;
        for (let index = words.length - 1; index >= 0 && words[index] === lastWord; index--) {
            run += 1;
        }

        return run;
    }

    private getWords(text: string): readonly string[] {
        return text
            .split(/[^\p{L}\p{N}']+/u)
            .filter((word) => word.length > 0);
    }

    /** Segment time of the last emitted timestamp: where the loop was cut. */
    private lastTimestampMs(generatedTail: readonly number[]): number | null {
        for (let index = generatedTail.length - 1; index >= 0; index--) {
            const token = generatedTail[index];
            if (token >= this.modelSettings.timestampBeginId) {
                return (token - this.modelSettings.timestampBeginId) * WhisperTranscriber.MS_PER_TIMESTAMP;
            }
        }

        return null;
    }

    private isRepeatingBlock(tail: readonly number[], period: number, nbRepetitions: number): boolean {
        const nbRequiredTokens = period * nbRepetitions;
        if (tail.length < nbRequiredTokens) {
            return false;
        }
        for (let offset = 0; offset < period; offset++) {
            const reference = tail[tail.length - 1 - offset];
            for (let repetition = 1; repetition < nbRepetitions; repetition++) {
                if (tail[tail.length - 1 - offset - repetition * period] !== reference) {
                    return false;
                }
            }
        }

        return true;
    }

    /** The trailing token period repeated back to back the most, or null when
     * the tail is not clearly periodic. */
    private loopPeriodAtTail(tail: readonly number[]): number | null {
        let bestPeriod: number | null = null;
        let bestRepetitions = 1;
        for (let period = 1; period <= WhisperTranscriber.LOOP_REVIEW_TOKENS / 2; period++) {
            let repetitions = 1;
            while (this.isRepeatingBlock(tail, period, repetitions + 1)) {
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
    private cutRepeatedPattern(tail: number[], tailLogProbs: number[]): void {
        const period = this.loopPeriodAtTail(tail);
        if (period === null) {
            return;
        }
        let nbRepetitions = 1;
        while (this.isRepeatingBlock(tail, period, nbRepetitions + 1)) {
            nbRepetitions += 1;
        }
        const nbDroppedTokens = period * (nbRepetitions - 1);
        tail.length -= nbDroppedTokens;
        tailLogProbs.length -= nbDroppedTokens;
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
            if (token >= this.modelSettings.timestampBeginId) {
                const endMs = (token - this.modelSettings.timestampBeginId) * WhisperTranscriber.MS_PER_TIMESTAMP;
                this.appendSegment(segments, startMs, endMs, textTokens, textLogProbs, false);
                startMs = endMs;
                continue;
            }
            if (startMs == null) {
                startMs = 0;
            }
            textTokens.push(token);
            textLogProbs.push(tokenLogProbs[index]);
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
            return WhisperTranscriber.LOOP_BREAK_CONFIDENCE;
        }
        let totalLogProbability = 0;
        for (const logProbability of textLogProbs) {
            totalLogProbability += logProbability;
        }

        return Math.exp(totalLogProbability / textLogProbs.length);
    }

    private validateWaveform(waveform: Float32Array): void {
        if (waveform.length !== WhisperModel.WAVEFORM_SAMPLES) {
            throw new AsrException(
                `Whisper expects ${WhisperModel.WAVEFORM_SAMPLES} samples per segment, got ${waveform.length}`,
            );
        }
        for (const sample of waveform) {
            if (!Number.isFinite(sample) || sample < -1 || sample > 1) {
                throw new AsrException('Whisper expects float samples within [-1, 1]');
            }
        }
    }
}
