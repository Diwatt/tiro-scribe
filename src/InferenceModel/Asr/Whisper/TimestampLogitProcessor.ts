import { TokenScoresMask } from './TokenScoresMask';

/**
 * TimestampLogitProcessor – Timestamp rules applied to the scores before the
 * decode loop picks the next token, mirroring the HF
 * WhisperTimeStampLogitsProcessor with the same semantics as
 * fixtures-local/whisper_decode.apply_logit_processors (which generated the
 * teacher-forcing references).
 *
 * Timestamp tokens live at the end of the vocabulary: index 50365 means
 * "0.0 s", each next index adds 0.02 s, up to the window length. Text tokens
 * sit below them, EOS (50257) closes a segment, and 50364 ("notimestamps")
 * is the marker that switches this mode off — so it must never be emitted
 * while timestamps are on.
 */
export class TimestampLogitProcessor {
    public static readonly EOS = 50257;
    public static readonly NOTIMESTAMPS = 50364;
    public static readonly TS_BEGIN = 50365;
    public static readonly MAX_INITIAL_TIMESTAMP_INDEX = 50;

    public static apply(logits: Float32Array, generatedTokens: readonly number[], isFirstGeneratedStep: boolean): void {
        TokenScoresMask.forbidToken(logits, TimestampLogitProcessor.NOTIMESTAMPS);
        TimestampLogitProcessor.applyProducedTimestampRules(logits, generatedTokens);
        if (isFirstGeneratedStep) {
            TimestampLogitProcessor.restrictFirstStepToInitialTimestamps(logits);
        }
        if (TimestampLogitProcessor.timestampRegionWins(logits)) {
            // the model is "saying" a timestamp: no text token may be picked
            TokenScoresMask.forbidRange(logits, 0, TimestampLogitProcessor.TS_BEGIN);
        }
    }

    /** Rules driven by the timestamps already produced: a closed timestamp
     * pair must be followed by text, a lone timestamp only by EOS or a later
     * timestamp, and time never goes back (an emitted timestamp cannot recur). */
    private static applyProducedTimestampRules(logits: Float32Array, generatedTokens: readonly number[]): void {
        const lastWasTs = TimestampLogitProcessor.isTimestamp(generatedTokens, generatedTokens.length - 1);
        const penultimateWasTs =
            generatedTokens.length < 2 ||
            TimestampLogitProcessor.isTimestamp(generatedTokens, generatedTokens.length - 2);
        if (lastWasTs) {
            if (penultimateWasTs) {
                // two timestamps in a row (or the initial one alone): text must follow
                TokenScoresMask.forbidRange(logits, TimestampLogitProcessor.TS_BEGIN, logits.length);
            } else {
                // timestamp just emitted: only EOS or the next timestamp
                TokenScoresMask.forbidRange(logits, 0, TimestampLogitProcessor.EOS);
            }
        }
        const lastTimestamp = TimestampLogitProcessor.lastTimestamp(generatedTokens);
        let tsLast = TimestampLogitProcessor.TS_BEGIN;
        if (lastTimestamp != null) {
            tsLast = lastWasTs && !penultimateWasTs ? lastTimestamp : lastTimestamp + 1;
        }
        TokenScoresMask.forbidRange(logits, TimestampLogitProcessor.TS_BEGIN, tsLast);
    }

    /** The first generated token opens the window: it must be one of the first
     * 50 timestamps (0 s to ~1 s), never text and never a far-out timestamp. */
    private static restrictFirstStepToInitialTimestamps(logits: Float32Array): void {
        TokenScoresMask.forbidRange(logits, 0, TimestampLogitProcessor.TS_BEGIN);
        TokenScoresMask.forbidRange(
            logits,
            TimestampLogitProcessor.TS_BEGIN + TimestampLogitProcessor.MAX_INITIAL_TIMESTAMP_INDEX + 1,
            logits.length,
        );
    }

    private static isTimestamp(tokens: readonly number[], index: number): boolean {
        return tokens[index] >= TimestampLogitProcessor.TS_BEGIN;
    }

    private static lastTimestamp(tokens: readonly number[]): number | null {
        for (let index = tokens.length - 1; index >= 0; index--) {
            const token = tokens[index];
            if (token >= TimestampLogitProcessor.TS_BEGIN) {
                return token;
            }
        }

        return null;
    }

    /** HF gate: when the timestamp region carries more probability mass than
     * the single best text token, no text token may be picked for this step. */
    private static timestampRegionWins(logits: Float32Array): boolean {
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
            if (index >= TimestampLogitProcessor.TS_BEGIN) {
                timestampWeight += weight;
            }
        }
        const logDenominator = Math.log(totalWeight);
        const timestampLogprob = Math.log(timestampWeight) - logDenominator;
        let bestTextLogprob = -Infinity;
        const textLimit = Math.min(TimestampLogitProcessor.TS_BEGIN, logits.length);
        for (let index = 0; index < textLimit; index++) {
            const logprob = logits[index] - bestScore - logDenominator;
            if (logprob > bestTextLogprob) {
                bestTextLogprob = logprob;
            }
        }

        return timestampLogprob > bestTextLogprob;
    }
}
