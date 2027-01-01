import type { WhisperModelSetting } from '../Value/WhisperModelSetting';

/**
 * TokenGenerationProgress – the running state of one segment generation: the
 * tokens emitted so far with their log-probabilities, the step and special-token
 * counters, and the loop-break outcome. One instance per segment, threaded
 * through the TokenGenerator phases.
 */
export class TokenGenerationProgress {
    public isLoopBroken = false;
    public lastToken: number | null = null;
    public loopBreakMs: number | null = null;
    public nbDecodeSteps = 0;
    public nbSpecialTokens = 0;
    public nbTokensAtLoopBreak: number | null = null;
    public readonly generatedTokens: number[] = [];
    public readonly tokenLogProbs: number[] = [];

    public constructor(private readonly modelSettings: WhisperModelSetting) {}

    /** Adds one emitted token: its id, its log-probability, and whether it
     * is a special token (between sot and the no-timestamps marker). */
    public addGeneratedToken(token: number, logProbability: number): void {
        this.generatedTokens.push(token);
        this.tokenLogProbs.push(logProbability);
        this.lastToken = token;
        if (token >= this.modelSettings.sotId && token <= this.modelSettings.tokenRule.noTimestampsId) {
            this.nbSpecialTokens += 1;
        }
    }

    public countDecodeStep(): void {
        this.nbDecodeSteps += 1;
    }

    /** Marks the loop break at the current token count, before the repeated
     * pattern is cut from the token lists. */
    public markLoopBroken(loopBreakMs: number | null): void {
        this.isLoopBroken = true;
        this.loopBreakMs = loopBreakMs;
        this.nbTokensAtLoopBreak = this.generatedTokens.length;
    }
}
