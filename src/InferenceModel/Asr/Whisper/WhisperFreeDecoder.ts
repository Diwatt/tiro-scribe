import { AsrException } from '@/Exception';
import type { WhisperLogitProcessors } from './WhisperLogitProcessors';
import { WhisperDecodeMode } from './WhisperLogitProcessors';
import { WhisperSegment } from './WhisperSegment';
import type { WhisperSpecialTokens } from './WhisperSpecialTokens';
import type { WhisperTokenizer } from './WhisperTokenizer';
import { WhisperTurboPrograms } from './WhisperTurboPrograms';

/**
 * WhisperFreeDecoder – Free greedy decoding of the turbo programs: encodes a
 * 30 s window, primes the transcribe prompt (ids read from the model's own
 * config), then lets decode_step generate until EOS, the 224-token cache cap
 * or a repetition loop. The HF logit processors run before every argmax, and
 * the emitted timestamps re-cut the stream into dated segments
 * ({startMs, endMs, text} relative to the window) decoded by the byte-level
 * BPE tokenizer. Zero loss: trailing text under an unclosed timestamp closes
 * at the window length.
 */
export class WhisperFreeDecoder {
    /** Greedy loop guard: the same token repeated this many times in a row ends the window. */
    public static readonly REPEAT_LOOP_LIMIT = 12;
    public static readonly WINDOW_MS = 30_000;
    /** One timestamp token spans 20 ms of the window. */
    public static readonly MS_PER_TIMESTAMP = 20;

    public constructor(
        private readonly programs: WhisperTurboPrograms,
        private readonly tokenizer: WhisperTokenizer,
        private readonly specialTokens: WhisperSpecialTokens,
        private readonly logitProcessors: WhisperLogitProcessors,
    ) {}

    /** Freely decodes one 30 s window into dated segments; the transcript
     * language is imposed, never free-detected. */
    public decode(waveform: Float32Array, languageTag: string): WhisperSegment[] {
        this.validateWaveform(waveform);
        const tokens = this.freeRun(waveform, languageTag);

        return this.segmentsFromTokens(tokens);
    }

    private freeRun(waveform: Float32Array, languageTag: string): readonly number[] {
        const prompt = this.specialTokens.transcribePrompt(languageTag);
        // the program cache holds the prompt and the generated tail: its real
        // capacity, read from the loaded bundle, is the hard ceiling on tokens
        const nbMaxGeneratedTokens = this.programs.getCacheLength() - prompt.length;
        const generatedTail: number[] = [];
        const encodings = this.programs.encode(waveform);
        this.programs.fillCrossKv(encodings);

        // prime the prompt; its final step emits the first generated token
        let lastGenerated: number | null = null;
        for (let position = 0; position < prompt.length; position++) {
            const logits = this.programs.decodeStep(prompt[position], position);
            if (position + 1 < prompt.length) {
                continue;
            }
            lastGenerated = this.pickToken(logits, generatedTail, true);
            generatedTail.push(lastGenerated);
        }

        let position = prompt.length;
        while (generatedTail.length < nbMaxGeneratedTokens) {
            if (lastGenerated === this.specialTokens.eosId || this.isLooping(generatedTail)) {
                break;
            }
            const logits = this.programs.decodeStep(lastGenerated as number, position);
            lastGenerated = this.pickToken(logits, generatedTail, false);
            generatedTail.push(lastGenerated);
            position++;
        }

        return generatedTail;
    }

    private pickToken(logits: Float32Array, generatedTail: readonly number[], isFirstGeneratedStep: boolean): number {
        this.logitProcessors.apply(logits, generatedTail, isFirstGeneratedStep, WhisperDecodeMode.Timestamps);

        return WhisperFreeDecoder.argmax(logits);
    }

    /** Greedy loop guard: the last token repeated REPEAT_LOOP_LIMIT times in a
     * row means the decode is stuck — the window ends there. */
    private isLooping(generatedTail: readonly number[]): boolean {
        const limit = WhisperFreeDecoder.REPEAT_LOOP_LIMIT;
        if (generatedTail.length < limit) {
            return false;
        }
        const last = generatedTail[generatedTail.length - 1];
        for (let index = 1; index < limit; index++) {
            if (generatedTail[generatedTail.length - 1 - index] !== last) {
                return false;
            }
        }

        return true;
    }

    /** Cuts the generated tokens into dated segments: text framed by a closed
     * timestamp pair is one segment; trailing text under an unclosed timestamp
     * closes at the window length (nothing is dropped). */
    private segmentsFromTokens(tokens: readonly number[]): WhisperSegment[] {
        const segments: WhisperSegment[] = [];
        let startMs: number | null = null;
        const textTokens: number[] = [];

        for (const token of tokens) {
            if (token === this.specialTokens.eosId) {
                break;
            }
            if (token >= this.specialTokens.timestampBeginId) {
                const endMs = (token - this.specialTokens.timestampBeginId) * WhisperFreeDecoder.MS_PER_TIMESTAMP;
                this.appendSegment(segments, startMs, endMs, textTokens);
                startMs = endMs;
                continue;
            }
            if (startMs == null) {
                startMs = 0;
            }
            textTokens.push(token);
        }

        this.appendSegment(segments, startMs, WhisperFreeDecoder.WINDOW_MS, textTokens);

        return segments;
    }

    private appendSegment(
        segments: WhisperSegment[],
        startMs: number | null,
        endMs: number,
        textTokens: number[],
    ): void {
        if (startMs == null || textTokens.length === 0) {
            return;
        }
        segments.push(WhisperSegment.create(startMs, endMs, this.tokenizer.decode(textTokens)));
        textTokens.length = 0;
    }

    private validateWaveform(waveform: Float32Array): void {
        if (waveform.length !== WhisperTurboPrograms.WAVEFORM_SAMPLES) {
            throw new AsrException(
                `Whisper turbo decode expects ${WhisperTurboPrograms.WAVEFORM_SAMPLES} samples, got ${waveform.length}`,
            );
        }
        for (const sample of waveform) {
            if (!Number.isFinite(sample) || sample < -1 || sample > 1) {
                throw new AsrException('Whisper turbo expects float samples within [-1, 1]');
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
