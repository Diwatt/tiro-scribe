import { AsrException } from '@/Exception';
import type { AsrVocabulary } from '../Parakeet/AsrVocabulary';
import { TimestampLogitProcessor } from './TimestampLogitProcessor';
import { WhisperLogitProcessors } from './WhisperLogitProcessors';
import { WhisperTurboPrograms } from './WhisperTurboPrograms';
import { WhisperSegment } from './WhisperSegment';

/**
 * WhisperFreeDecoder – Free greedy decoding of the turbo programs: encodes a
 * 30 s window, primes the timestamps prompt, then lets decode_step generate
 * until EOS, the 224-token cache cap or a repetition loop. The HF logit
 * processors (timestamp rules + special-token suppression) run before every
 * argmax, and the emitted timestamps re-cut the stream into dated segments
 * ({startMs, endMs, text} relative to the window). Zero loss: trailing text
 * under an unclosed timestamp closes at the window length.
 */
export class WhisperFreeDecoder {
    /** decode_step cache capacity of the exported programs: hard ceiling on
     * generated tokens per window. */
    public static readonly MAX_GENERATED_TOKENS = 224;
    /** Greedy loop guard: the same token repeated this many times in a row ends the window. */
    public static readonly REPEAT_LOOP_LIMIT = 12;
    public static readonly WINDOW_MS = 30_000;
    /** One timestamp token spans 20 ms of the window. */
    public static readonly MS_PER_TIMESTAMP = 20;
    /** Special tokens Whisper must never emit (sot, language tags, transcript
     * markers, notimestamps). EOS (50257) and the timestamp region stay
     * pickable. Aligned on whisper_decode.py — the continuous-reference WER
     * validation is the final check. */
    public static readonly SUPPRESS_TOKENS: readonly number[] = WhisperFreeDecoder.buildSuppressTokens();
    /** Timestamps-mode decode prompt, mirroring whisper_decode.py: [sot, fr, prev marker]. */
    public static readonly PROMPT_TIMESTAMPS_MODE: readonly number[] = [50258, 50265, 50360];

    public constructor(
        private readonly programs: WhisperTurboPrograms,
        private readonly vocabulary: AsrVocabulary,
    ) {}

    /** Freely decodes one 30 s window into dated segments. */
    public decode(waveform: Float32Array): WhisperSegment[] {
        this.validateWaveform(waveform);
        const tokens = this.freeRun(waveform);

        return this.segmentsFromTokens(tokens);
    }

    private freeRun(waveform: Float32Array): readonly number[] {
        const prompt = WhisperFreeDecoder.PROMPT_TIMESTAMPS_MODE;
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
        while (generatedTail.length < WhisperFreeDecoder.MAX_GENERATED_TOKENS) {
            if (lastGenerated === TimestampLogitProcessor.EOS || this.isLooping(generatedTail)) {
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
        WhisperLogitProcessors.apply(logits, generatedTail, isFirstGeneratedStep, 'timestamps', WhisperFreeDecoder.SUPPRESS_TOKENS);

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
            if (token === TimestampLogitProcessor.EOS) {
                break;
            }
            if (token >= TimestampLogitProcessor.TS_BEGIN) {
                const endMs = (token - TimestampLogitProcessor.TS_BEGIN) * WhisperFreeDecoder.MS_PER_TIMESTAMP;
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

    private appendSegment(segments: WhisperSegment[], startMs: number | null, endMs: number, textTokens: number[]): void {
        if (startMs == null || textTokens.length === 0) {
            return;
        }
        segments.push(WhisperSegment.create(startMs, endMs, this.vocabulary.decode(textTokens)));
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

    private static buildSuppressTokens(): readonly number[] {
        const tokens: number[] = [];
        for (let token = 50258; token <= TimestampLogitProcessor.NOTIMESTAMPS; token++) {
            tokens.push(token);
        }

        return tokens;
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
