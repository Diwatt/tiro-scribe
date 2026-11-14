import { TokenScoresMask } from './TokenScoresMask';
import type { WhisperSpecialTokens } from './WhisperSpecialTokens';

/**
 * TimestampLogitProcessor – Before the decode loop picks the next token,
 * forbids every token that would break Whisper's timestamp grammar, with the
 * exact HF WhisperTimeStampLogitsProcessor semantics the teacher-forcing
 * references were generated with. Token ids come from the model's own
 * generation_config.json via WhisperSpecialTokens.
 *
 * The grammar: a timestamp token opens a segment, the next one closes it, and
 * the segment text sits between the two; EOS ends the transcript; the
 * no-timestamps marker never leaks into a timestamps-mode decode; time never
 * goes back.
 */
export class TimestampLogitProcessor {
    public constructor(private readonly specialTokens: WhisperSpecialTokens) {}

    public apply(logits: Float32Array, generatedTokens: readonly number[], isFirstGeneratedStep: boolean): void {
        this.forbidNoTimestampsMarker(logits);
        this.forbidTokensInconsistentWithProducedTimestamps(logits, generatedTokens);
        if (isFirstGeneratedStep) {
            this.forbidOutsideInitialTimestamps(logits);
        }
        if (this.isTimestampMassDominant(logits)) {
            // the model is "saying" a timestamp: no text token may be picked this step
            this.forbidText(logits);
        }
    }

    /** Distinguishes a closed segment (two timestamps in a row, or the lone
     * opening one: text must follow) from an open one (only EOS or a later
     * timestamp may close it), and never lets time go back. */
    private forbidTokensInconsistentWithProducedTimestamps(logits: Float32Array, generatedTokens: readonly number[]): void {
        const lastIsTimestamp = this.isTimestamp(generatedTokens, generatedTokens.length - 1);
        const penultimateIsTimestamp =
            generatedTokens.length < 2 || this.isTimestamp(generatedTokens, generatedTokens.length - 2);
        if (lastIsTimestamp) {
            if (penultimateIsTimestamp) {
                this.forbidTimestamps(logits);
            } else {
                this.forbidTextWithinOpenSegment(logits);
            }
        }
        this.forbidPastTimestamps(logits, generatedTokens, lastIsTimestamp, penultimateIsTimestamp);
    }

    private forbidNoTimestampsMarker(logits: Float32Array): void {
        TokenScoresMask.forbidToken(logits, this.specialTokens.noTimestampsId);
    }

    /** A closed segment just ended: the next token is text, never a timestamp. */
    private forbidTimestamps(logits: Float32Array): void {
        TokenScoresMask.forbidRange(logits, this.specialTokens.timestampBeginId, logits.length);
    }

    /** A segment is open (opened by the last timestamp): only EOS or a later
     * timestamp may follow, no text. */
    private forbidTextWithinOpenSegment(logits: Float32Array): void {
        TokenScoresMask.forbidRange(logits, 0, this.specialTokens.eosId);
    }

    /** Monotonicity: an emitted timestamp cannot recur, and an open segment
     * cannot be closed by its own opening time. */
    private forbidPastTimestamps(
        logits: Float32Array,
        generatedTokens: readonly number[],
        lastIsTimestamp: boolean,
        penultimateIsTimestamp: boolean,
    ): void {
        const latest = this.lastProducedTimestamp(generatedTokens);
        let firstAllowedTimestamp = this.specialTokens.timestampBeginId;
        if (latest != null) {
            firstAllowedTimestamp = lastIsTimestamp && !penultimateIsTimestamp ? latest : latest + 1;
        }
        TokenScoresMask.forbidRange(logits, this.specialTokens.timestampBeginId, firstAllowedTimestamp);
    }

    /** The first generated token opens the window: it must be one of the first
     * initial timestamps (0 s to ~1 s), never text and never a far-out timestamp. */
    private forbidOutsideInitialTimestamps(logits: Float32Array): void {
        const firstForbiddenTimestamp =
            this.specialTokens.timestampBeginId + this.specialTokens.maxInitialTimestampIndex + 1;
        TokenScoresMask.forbidRange(logits, 0, this.specialTokens.timestampBeginId);
        TokenScoresMask.forbidRange(logits, firstForbiddenTimestamp, logits.length);
    }

    /** The text tokens of the whole vocabulary: forbidden when the model is
     * "saying" a timestamp, kept when it is writing a segment. */
    private forbidText(logits: Float32Array): void {
        TokenScoresMask.forbidRange(logits, 0, this.specialTokens.timestampBeginId);
    }

    private isTimestamp(tokens: readonly number[], index: number): boolean {
        return tokens[index] >= this.specialTokens.timestampBeginId;
    }

    private lastProducedTimestamp(tokens: readonly number[]): number | null {
        for (let index = tokens.length - 1; index >= 0; index--) {
            const token = tokens[index];
            if (token >= this.specialTokens.timestampBeginId) {
                return token;
            }
        }

        return null;
    }

    /** HF gate: when the timestamp region carries more probability mass than
     * the single best text token, no text token may be picked for this step. */
    private isTimestampMassDominant(logits: Float32Array): boolean {
        let bestScore = -Infinity;
        for (const logit of logits) {
            if (logit > bestScore) {
                bestScore = logit;
            }
        }
        let totalWeight = 0;
        let timestampWeight = 0;
        for (let index = 0; index < logits.length; index++) {
            const weight = Math.exp(logits[index] - bestScore);
            totalWeight += weight;
            if (index >= this.specialTokens.timestampBeginId) {
                timestampWeight += weight;
            }
        }
        const logDenominator = Math.log(totalWeight);
        const timestampLogprob = Math.log(timestampWeight) - logDenominator;
        let bestTextLogprob = -Infinity;
        const textLimit = Math.min(this.specialTokens.timestampBeginId, logits.length);
        for (let index = 0; index < textLimit; index++) {
            const logprob = logits[index] - bestScore - logDenominator;
            if (logprob > bestTextLogprob) {
                bestTextLogprob = logprob;
            }
        }

        return timestampLogprob > bestTextLogprob;
    }
}
