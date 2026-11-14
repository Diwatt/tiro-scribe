import { AsrException } from '@/Exception';
import { DatedText } from '../Transcript/DatedText';
import type { WhisperModelSettings } from './WhisperModelSettings';
import type { WhisperTextDecoder } from './WhisperTextDecoder';
import { TimestampsMode } from './WordChoiceRules';
import type { WordChoiceRules } from './WordChoiceRules';
import { WhisperModel } from './WhisperModel';

/**
 * WhisperTranscriber – Turns one 30 s window of speech into dated transcript
 * segments: it encodes the audio, then lets the model generate its next word
 * again and again until the transcript ends, the model memory is full or the
 * text visibly repeats. Timestamp tokens re-cut the stream into segments and
 * the transcript language is imposed, never guessed.
 */
export class WhisperTranscriber {
    public static readonly WINDOW_MS = 30_000;
    /** One timestamp token spans 20 ms of the window. */
    public static readonly MS_PER_TIMESTAMP = 20;
    /** Loop guard: a block of this many tokens or fewer must repeat this many
     * times to be considered stuck (short blocks do occur in real speech). */
    public static readonly SHORT_LOOP_BLOCK_REPETITIONS = 3;
    public static readonly LONG_LOOP_BLOCK_REPETITIONS = 2;
    /** Loop guard: how many trailing tokens the repetition check reviews. */
    public static readonly LOOP_REVIEW_TOKENS = 32;
    /** Whisper's own loop threshold: when most of the reviewed tokens reuse
     * the same few ids, the model is going in circles. */
    public static readonly LOOP_COMPRESSION_RATIO = 1.35;

    public constructor(
        private readonly model: WhisperModel,
        private readonly textDecoder: WhisperTextDecoder,
        private readonly settings: WhisperModelSettings,
        private readonly wordChoiceRules: WordChoiceRules,
    ) {}

    /** Transcribes one 30 s window into dated segments; the transcript
     * language is imposed, never guessed. */
    public transcribe(waveform: Float32Array, languageTag: string): DatedText[] {
        this.validateWaveform(waveform);
        const tokens = this.generateTokens(waveform, languageTag);

        return this.segmentsFromTokens(tokens);
    }

    private generateTokens(waveform: Float32Array, languageTag: string): readonly number[] {
        const prompt = this.settings.transcribePrompt(languageTag);
        // the model memory holds the prompt and the generated tail: its real
        // capacity, read from the loaded bundle, is the hard ceiling on words
        const nbMaxGeneratedTokens = this.model.getCacheLength() - prompt.length;
        const generatedTail: number[] = [];
        const encodings = this.model.encode(waveform);
        this.model.fillCrossKv(encodings);

        // prime the prompt; its final step emits the first generated token
        let lastGenerated: number | null = null;
        for (let position = 0; position < prompt.length; position++) {
            const logits = this.model.decodeStep(prompt[position], position);
            if (position + 1 < prompt.length) {
                continue;
            }
            lastGenerated = this.pickToken(logits, generatedTail, true);
            generatedTail.push(lastGenerated);
        }

        let position = prompt.length;
        while (generatedTail.length < nbMaxGeneratedTokens) {
            if (lastGenerated === this.settings.eosId || this.isLooping(generatedTail)) {
                break;
            }
            const logits = this.model.decodeStep(lastGenerated as number, position);
            lastGenerated = this.pickToken(logits, generatedTail, false);
            generatedTail.push(lastGenerated);
            position++;
        }

        return generatedTail;
    }

    private pickToken(logits: Float32Array, generatedTail: readonly number[], isFirstGeneratedStep: boolean): number {
        this.wordChoiceRules.apply(logits, generatedTail, isFirstGeneratedStep, TimestampsMode.WithTimestamps);

        return WhisperTranscriber.argmax(logits);
    }

    /** Two loop guards: a block of tokens repeated back to back, or a tail
     * that keeps reusing the same few tokens instead of moving forward. */
    private isLooping(generatedTail: readonly number[]): boolean {
        return this.repeatsABlock(generatedTail) || this.repeatsMostlyTheSameTokens(generatedTail);
    }

    /** A block of tokens repeated back to back means the model is stuck: a
     * short block needs one more repetition to rule out real speech hesitations. */
    private repeatsABlock(generatedTail: readonly number[]): boolean {
        for (let blockLength = 2; blockLength <= WhisperTranscriber.LOOP_REVIEW_TOKENS / 2; blockLength++) {
            const nbRepetitions =
                blockLength <= 4
                    ? WhisperTranscriber.SHORT_LOOP_BLOCK_REPETITIONS
                    : WhisperTranscriber.LONG_LOOP_BLOCK_REPETITIONS;
            if (this.blockRepeats(generatedTail, blockLength, nbRepetitions)) {
                return true;
            }
        }

        return false;
    }

    private blockRepeats(generatedTail: readonly number[], blockLength: number, nbRepetitions: number): boolean {
        const nbRequiredTokens = blockLength * nbRepetitions;
        if (generatedTail.length < nbRequiredTokens) {
            return false;
        }
        for (let offset = 0; offset < blockLength; offset++) {
            const reference = generatedTail[generatedTail.length - 1 - offset];
            for (let repetition = 1; repetition < nbRepetitions; repetition++) {
                if (generatedTail[generatedTail.length - 1 - offset - repetition * blockLength] !== reference) {
                    return false;
                }
            }
        }

        return true;
    }

    /** Whisper's compression check on the recent tail: when the last tokens
     * reuse mostly the same few ids, the model is going in circles. */
    private repeatsMostlyTheSameTokens(generatedTail: readonly number[]): boolean {
        const recent = generatedTail.slice(-WhisperTranscriber.LOOP_REVIEW_TOKENS);
        if (recent.length < WhisperTranscriber.LOOP_REVIEW_TOKENS) {
            return false;
        }

        return recent.length / new Set(recent).size > WhisperTranscriber.LOOP_COMPRESSION_RATIO;
    }

    /** Cuts the generated tokens into dated segments: text framed by a closed
     * timestamp pair is one segment; trailing text under an unclosed timestamp
     * closes at the window length (nothing is dropped). */
    private segmentsFromTokens(tokens: readonly number[]): DatedText[] {
        const segments: DatedText[] = [];
        let startMs: number | null = null;
        const textTokens: number[] = [];

        for (const token of tokens) {
            if (token === this.settings.eosId) {
                break;
            }
            if (token >= this.settings.timestampBeginId) {
                const endMs = (token - this.settings.timestampBeginId) * WhisperTranscriber.MS_PER_TIMESTAMP;
                this.appendSegment(segments, startMs, endMs, textTokens);
                startMs = endMs;
                continue;
            }
            if (startMs == null) {
                startMs = 0;
            }
            textTokens.push(token);
        }

        this.appendSegment(segments, startMs, WhisperTranscriber.WINDOW_MS, textTokens);

        return segments;
    }

    private appendSegment(
        segments: DatedText[],
        startMs: number | null,
        endMs: number,
        textTokens: number[],
    ): void {
        if (startMs == null || textTokens.length === 0) {
            return;
        }
        segments.push(new DatedText(startMs, endMs, this.textDecoder.decode(textTokens)));
        textTokens.length = 0;
    }

    private validateWaveform(waveform: Float32Array): void {
        if (waveform.length !== WhisperModel.WAVEFORM_SAMPLES) {
            throw new AsrException(
                `Whisper expects ${WhisperModel.WAVEFORM_SAMPLES} samples per window, got ${waveform.length}`,
            );
        }
        for (const sample of waveform) {
            if (!Number.isFinite(sample) || sample < -1 || sample > 1) {
                throw new AsrException('Whisper expects float samples within [-1, 1]');
            }
        }
    }

    private static argmax(values: Float32Array): number {
        let best = 0;
        for (let index = 1; index < values.length; index++) {
            if (values[index] > values[best]) {
                best = index;
            }
        }

        return best;
    }
}
