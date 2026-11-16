import { AsrException } from '@/Exception';
import { ForbiddenTokens } from './ForbiddenTokens';
import { NextTokenDecision } from './NextTokenDecision';
import { NextTokenZones } from './NextTokenZones';
import { TimestampRules } from './TimestampRules';
import type { TokenScores } from './TokenScores';
import type { WhisperModelSettings } from './WhisperModelSettings';

/**
 * TimestampsMode - which prompt family a window decodes with: timestamps
 * (text interleaved with per-segment `<|0.00|>`-style tokens) or notimestamps
 * (plain text for the whole window).
 */
export enum TimestampsMode {
    WithTimestamps = 'timestamps',
    WithoutTimestamps = 'notimestamps',
}

/**
 * TokenRules – Decides in ONE pass over the model scores which token comes
 * next and how sure the model is. The timestamp grammar carves the allowed
 * regions out of the vocabulary, the scan reads each allowed region once, the
 * mass gate compares the timestamp region against the best text token, and
 * the confidence sums the mass around the winner. The order mirrors the HF
 * processors that generated the references: grammar regions first, gate on
 * the raw scores (a suppressed token still carries weight there), suppression
 * applied to the pick only. The candidate buffers and the returned decision
 * are reused between steps: nothing is allocated per token.
 */
export class TokenRules {
    /** Scores further than this from the best one carry a weight below e^-20
     * each in the confidence: leaving them out shifts the result by at most
     * nbTokens x e^-20 (about 1.1e-4 relative on the 51,866-token vocabulary). */
    public static readonly CONFIDENCE_CUTOFF = 20;
    private static readonly CANDIDATE_REVIEW_LIMIT = 1024;

    private readonly candidateIds: number[] = [];
    private readonly candidateScores: number[] = [];
    private readonly decision = new NextTokenDecision();
    private readonly forbiddenTokens: ForbiddenTokens;
    private readonly timestampRules: TimestampRules;

    public constructor(private readonly modelSettings: WhisperModelSettings) {
        this.forbiddenTokens = new ForbiddenTokens(modelSettings);
        this.timestampRules = new TimestampRules(modelSettings);
        TokenRules.validateLayout(modelSettings);
    }

    public decideNextToken(
        scores: TokenScores,
        generatedTokens: readonly number[],
        isFirstGeneratedStep: boolean,
        mode: TimestampsMode,
    ): NextTokenDecision {
        const zones =
            mode === TimestampsMode.WithTimestamps
                ? this.timestampRules.allowedRegions(generatedTokens, isFirstGeneratedStep, scores.getNbTokens())
                : NextTokenZones.wholeVocabulary(scores.getNbTokens());
        this.candidateIds.length = 0;
        this.candidateScores.length = 0;
        const text = this.scanTextRegion(scores.values, zones, isFirstGeneratedStep, mode);
        const timestamps = this.scanTimestampRegion(scores.values, zones);
        // the gate closes the text side when the timestamp region outweighs
        // the best text token: the winner is then the best timestamp even
        // when a text token outranks it (the reference zeroes the region).
        // Otherwise a tie goes to the lowest id, and text ids sit below
        // timestamp ids
        const isTimestampDominant = timestamps.logSumExp > text.bestGateTextScore;
        let chosenTokenId: number;
        let chosenScore: number;
        if (isTimestampDominant || timestamps.bestTimestampScore > text.bestTextScore) {
            chosenTokenId = timestamps.bestTimestampId;
            chosenScore = timestamps.bestTimestampScore;
        } else {
            chosenTokenId = text.bestTextId;
            chosenScore = text.bestTextScore;
        }
        if (chosenTokenId < 0) {
            throw new AsrException('Whisper decode step found no allowed token: the rules forbid the whole vocabulary');
        }
        const logProbability = this.logProbabilityOf(chosenScore, timestamps.logSumExp, isTimestampDominant);
        this.decision.prepare(chosenTokenId, logProbability);

        return this.decision;
    }

    private keepClosest(bestScore: number): void {
        const cutoff = bestScore - TokenRules.CONFIDENCE_CUTOFF;
        let nbKept = 0;
        for (let index = 0; index < this.candidateIds.length; index++) {
            if (this.candidateScores[index] > cutoff) {
                this.candidateIds[nbKept] = this.candidateIds[index];
                this.candidateScores[nbKept] = this.candidateScores[index];
                nbKept += 1;
            }
        }
        this.candidateIds.length = nbKept;
        this.candidateScores.length = nbKept;
    }

    /** ln of the model's probability at the chosen token: the summed mass of
     * every allowed score within CONFIDENCE_CUTOFF of it — the timestamp side
     * carries its whole region as one already-summed mass. When the gate
     * closed the text side, its candidates leave the sum like in the
     * reference, which zeroes the region. */
    private logProbabilityOf(chosenScore: number, timestampsLogSumExp: number, isTimestampDominant: boolean): number {
        let weightSum = 0;
        if (!isTimestampDominant) {
            for (const score of this.candidateScores) {
                if (score > chosenScore - TokenRules.CONFIDENCE_CUTOFF) {
                    weightSum += Math.exp(score - chosenScore);
                }
            }
        }
        weightSum += Math.exp(timestampsLogSumExp - chosenScore);

        return -Math.log(weightSum);
    }

    /** ln of the region's summed weight relative to its own best score;
     * -Infinity for an empty region (its mass is zero). */
    private logSumExp(values: Float32Array, firstId: number, endId: number, bestScore: number): number {
        if (bestScore === -Infinity) {
            return -Infinity;
        }
        let weightSum = 0;
        for (let tokenId = firstId; tokenId < endId; tokenId++) {
            weightSum += Math.exp(values[tokenId] - bestScore);
        }

        return bestScore + Math.log(weightSum);
    }

    private scanTextRegion(
        values: Float32Array,
        zones: NextTokenZones,
        isFirstGeneratedStep: boolean,
        mode: TimestampsMode,
    ): {
        bestGateTextScore: number;
        bestTextId: number;
        bestTextScore: number;
    } {
        const suppressLookup = this.forbiddenTokens.suppressLookupFor(values.length);
        const beginSuppressLookup = isFirstGeneratedStep
            ? this.forbiddenTokens.beginSuppressLookupFor(values.length)
            : null;
        const isTimestampsMode = mode === TimestampsMode.WithTimestamps;
        const noTimestampsId = this.modelSettings.noTimestampsId;
        let bestGateTextScore = -Infinity;
        let bestTextId = -1;
        let bestTextScore = -Infinity;
        for (let tokenId = zones.textFirstId; tokenId < zones.textEndId; tokenId++) {
            if (isTimestampsMode && tokenId === noTimestampsId) {
                continue;
            }
            const score = values[tokenId];
            if (score > bestGateTextScore) {
                // the gate weighs the raw scores: a suppressed token still
                // carries weight here, like in the reference
                bestGateTextScore = score;
            }
            if (suppressLookup[tokenId] === 1 || (beginSuppressLookup !== null && beginSuppressLookup[tokenId] === 1)) {
                continue;
            }
            if (score > bestTextScore) {
                bestTextScore = score;
                bestTextId = tokenId;
            }
            if (score > bestTextScore - TokenRules.CONFIDENCE_CUTOFF) {
                this.candidateIds.push(tokenId);
                this.candidateScores.push(score);
                if (this.candidateIds.length === TokenRules.CANDIDATE_REVIEW_LIMIT) {
                    this.keepClosest(bestTextScore);
                }
            }
        }

        return { bestGateTextScore, bestTextId, bestTextScore };
    }

    private scanTimestampRegion(
        values: Float32Array,
        zones: NextTokenZones,
    ): {
        bestTimestampId: number;
        bestTimestampScore: number;
        logSumExp: number;
    } {
        let bestTimestampId = -1;
        let bestTimestampScore = -Infinity;
        for (let tokenId = zones.timestampsFirstId; tokenId < zones.timestampsEndId; tokenId++) {
            const score = values[tokenId];
            if (score > bestTimestampScore) {
                bestTimestampScore = score;
                bestTimestampId = tokenId;
            }
        }

        return {
            bestTimestampId,
            bestTimestampScore,
            logSumExp: this.logSumExp(values, zones.timestampsFirstId, zones.timestampsEndId, bestTimestampScore),
        };
    }

    /** The scan treats the suppressed and marker tokens as text-side ids and
     * the timestamp region as suppression-free: a model breaking that layout
     * would silently decode wrong, so it is rejected at construction. */
    private static validateLayout(modelSettings: WhisperModelSettings): void {
        const textSideIds = [
            modelSettings.eosId,
            modelSettings.noTimestampsId,
            ...modelSettings.suppressTokens,
            ...modelSettings.beginSuppressTokens,
        ];
        const offender = textSideIds.find((tokenId) => tokenId >= modelSettings.timestampBeginId);
        if (offender !== undefined) {
            throw new AsrException(
                `Whisper settings put token ${offender} in the timestamp region (first timestamp id ${modelSettings.timestampBeginId})`,
            );
        }
    }
}
