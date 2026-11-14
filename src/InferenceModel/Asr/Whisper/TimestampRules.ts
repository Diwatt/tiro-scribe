import type { TokenScores } from './TokenScores';
import type { WhisperModelSettings } from './WhisperModelSettings';

/**
 * TimestampRules – Before the decode loop picks the next token,
 * forbids every token that would break Whisper's timestamp grammar, with the
 * exact HF WhisperTimeStampLogitsProcessor semantics the teacher-forcing
 * references were generated with. Token ids come from the model's own
 * generation_config.json via WhisperModelSettings.
 *
 * The grammar: a timestamp token opens a segment, the next one closes it, and
 * the segment text sits between the two; EOS ends the transcript; the
 * no-timestamps marker never leaks into a timestamps-mode decode; time never
 * goes back.
 */
export class TimestampRules {
    public constructor(private readonly modelSettings: WhisperModelSettings) {}

    public apply(scores: TokenScores, generatedTokens: readonly number[], isFirstGeneratedStep: boolean): void {
        this.forbidNoTimestampsMarker(scores);
        this.forbidTokensInconsistentWithProducedTimestamps(scores, generatedTokens);
        if (isFirstGeneratedStep) {
            this.forbidOutsideInitialTimestamps(scores);
        }
        if (this.isTimestampMassDominant(scores)) {
            // the model is "saying" a timestamp: no text token may be picked this step
            this.forbidText(scores);
        }
    }

    /** Distinguishes a closed segment (two timestamps in a row, or the lone
     * opening one: text must follow) from an open one (only EOS or a later
     * timestamp may close it), and never lets time go back. */
    private forbidTokensInconsistentWithProducedTimestamps(scores: TokenScores, generatedTokens: readonly number[]): void {
        const lastIsTimestamp = this.isTimestamp(generatedTokens, generatedTokens.length - 1);
        const penultimateIsTimestamp =
            generatedTokens.length < 2 || this.isTimestamp(generatedTokens, generatedTokens.length - 2);
        if (lastIsTimestamp) {
            if (penultimateIsTimestamp) {
                this.forbidTimestamps(scores);
            } else {
                this.forbidTextWithinOpenSegment(scores);
            }
        }
        this.forbidPastTimestamps(scores, generatedTokens, lastIsTimestamp, penultimateIsTimestamp);
    }

    private forbidNoTimestampsMarker(scores: TokenScores): void {
        scores.forbid(this.modelSettings.noTimestampsId);
    }

    /** A closed segment just ended: the next token is text, never a timestamp. */
    private forbidTimestamps(scores: TokenScores): void {
        scores.forbidRange(this.modelSettings.timestampBeginId, scores.getNbTokens());
    }

    /** A segment is open (opened by the last timestamp): only EOS or a later
     * timestamp may follow, no text. */
    private forbidTextWithinOpenSegment(scores: TokenScores): void {
        scores.forbidRange(0, this.modelSettings.eosId);
    }

    /** Monotonicity: an emitted timestamp cannot recur, and an open segment
     * cannot be closed by its own opening time. */
    private forbidPastTimestamps(
        scores: TokenScores,
        generatedTokens: readonly number[],
        lastIsTimestamp: boolean,
        penultimateIsTimestamp: boolean,
    ): void {
        const latest = this.lastProducedTimestamp(generatedTokens);
        let firstAllowedTimestamp = this.modelSettings.timestampBeginId;
        if (latest != null) {
            firstAllowedTimestamp = lastIsTimestamp && !penultimateIsTimestamp ? latest : latest + 1;
        }
        scores.forbidRange(this.modelSettings.timestampBeginId, firstAllowedTimestamp);
    }

    /** The first generated token opens the window: it must be one of the first
     * initial timestamps (0 s to ~1 s), never text and never a far-out timestamp. */
    private forbidOutsideInitialTimestamps(scores: TokenScores): void {
        const firstForbiddenTimestamp =
            this.modelSettings.timestampBeginId + this.modelSettings.maxInitialTimestampIndex + 1;
        scores.forbidRange(0, this.modelSettings.timestampBeginId);
        scores.forbidRange(firstForbiddenTimestamp, scores.getNbTokens());
    }

    /** The text tokens of the whole vocabulary: forbidden when the model is
     * "saying" a timestamp, kept when it is writing a segment. */
    private forbidText(scores: TokenScores): void {
        scores.forbidRange(0, this.modelSettings.timestampBeginId);
    }

    private isTimestamp(tokens: readonly number[], index: number): boolean {
        return tokens[index] >= this.modelSettings.timestampBeginId;
    }

    private lastProducedTimestamp(tokens: readonly number[]): number | null {
        for (let index = tokens.length - 1; index >= 0; index--) {
            const token = tokens[index];
            if (token >= this.modelSettings.timestampBeginId) {
                return token;
            }
        }

        return null;
    }

    /** HF gate: when the timestamp region carries more probability mass than
     * the single best text token, no text token may be picked for this step. */
    private isTimestampMassDominant(scores: TokenScores): boolean {
        const values = scores.values;
        let bestScore = -Infinity;
        for (const score of values) {
            if (score > bestScore) {
                bestScore = score;
            }
        }
        let totalWeight = 0;
        let timestampWeight = 0;
        for (let tokenId = 0; tokenId < values.length; tokenId++) {
            const weight = Math.exp(values[tokenId] - bestScore);
            totalWeight += weight;
            if (tokenId >= this.modelSettings.timestampBeginId) {
                timestampWeight += weight;
            }
        }
        const logDenominator = Math.log(totalWeight);
        const timestampLogprob = Math.log(timestampWeight) - logDenominator;
        let bestTextLogprob = -Infinity;
        const textLimit = Math.min(this.modelSettings.timestampBeginId, values.length);
        for (let tokenId = 0; tokenId < textLimit; tokenId++) {
            const logprob = values[tokenId] - bestScore - logDenominator;
            if (logprob > bestTextLogprob) {
                bestTextLogprob = logprob;
            }
        }

        return timestampLogprob > bestTextLogprob;
    }
}
