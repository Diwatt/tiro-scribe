import type { TokenRule } from 'tiro-dsp';
import { GrammarState, type TiroDsp, TiroDspUnavailableException } from 'tiro-dsp';
import type { AppLogger } from '@/Core/AppLogger';
import { AsrException, ErrorMessage } from '@/Exception';
import type { WhisperModelSetting } from '../Value/WhisperModelSetting';
import { ChosenToken } from './ChosenToken';
import { TimestampGrammar, type TimestampsMode } from './TimestampGrammar';
import { TypeScriptTokenPicker } from './TypeScriptTokenPicker';
import type { NextTokenRuleInput } from './Value/NextTokenRuleInput';
import type { NextTokenScoreVector } from './Value/NextTokenScoreVector';

/**
 * NextTokenPicker – Picks the next token and measures how sure the model is.
 * The native TiroDsp picker runs the scan in Rust (one synchronous call per
 * step, the score bytes read in place); when the native module is absent, the
 * TypeScript picker takes over with one warning.
 */
export class NextTokenPicker {
    private readonly decision = new ChosenToken();
    private readonly timestampGrammar: TimestampGrammar;
    private readonly tokenRule: TokenRule;
    private readonly typeScriptPicker: TypeScriptTokenPicker;
    private hasWarnedFallback = false;
    private isNativeAvailable = true;

    public constructor(
        modelSettings: WhisperModelSetting,
        private readonly dsp: TiroDsp,
        private readonly logger: AppLogger,
    ) {
        modelSettings.validateLayout();
        this.timestampGrammar = new TimestampGrammar(modelSettings);
        this.tokenRule = modelSettings.buildTokenRule();
        this.typeScriptPicker = new TypeScriptTokenPicker(modelSettings, this.timestampGrammar);
    }

    public decideNextToken(
        scores: NextTokenScoreVector,
        generatedTokens: readonly number[],
        isFirstGeneratedStep: boolean,
        mode: TimestampsMode,
    ): ChosenToken {
        if (this.isNativeAvailable) {
            const pick = this.pickWithNative(scores, generatedTokens, isFirstGeneratedStep, mode);
            if (pick != null) {
                return pick;
            }
        }

        return this.typeScriptPicker.pick(scores, generatedTokens, isFirstGeneratedStep, mode);
    }

    private static toGrammarState(ruleInput: NextTokenRuleInput): GrammarState {
        return new GrammarState(
            ruleInput.lastIsTimestamp,
            ruleInput.penultimateIsTimestamp,
            ruleInput.lastTimestampId,
            ruleInput.isFirstStep,
            ruleInput.timestampsMode,
        );
    }

    /** The native pick, or null once the native module turns out to be absent:
     * any other native failure is a real decode error. */
    private pickWithNative(
        scores: NextTokenScoreVector,
        generatedTokens: readonly number[],
        isFirstGeneratedStep: boolean,
        mode: TimestampsMode,
    ): ChosenToken | null {
        const ruleInput = this.timestampGrammar.computeGrammarState(generatedTokens, isFirstGeneratedStep, mode);
        try {
            const pick = this.dsp.pickNextWhisperToken(
                scores.values,
                this.tokenRule,
                NextTokenPicker.toGrammarState(ruleInput),
            );
            this.decision.prepare(pick.tokenId, pick.logProbability);

            return this.decision;
        } catch (error: unknown) {
            if (!(error instanceof TiroDspUnavailableException)) {
                throw new AsrException(ErrorMessage.describe(error), error instanceof Error ? error : undefined);
            }
            this.isNativeAvailable = false;
            this.warnFallbackOnce();

            return null;
        }
    }

    private warnFallbackOnce(): void {
        if (this.hasWarnedFallback) {
            return;
        }
        this.hasWarnedFallback = true;
        this.logger.warn('[NextTokenPicker] TiroDsp unavailable, falling back to the TypeScript token picker');
    }
}
