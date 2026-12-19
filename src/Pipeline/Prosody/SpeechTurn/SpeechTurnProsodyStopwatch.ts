import { SpeechTurnProsodyTiming } from './Value/SpeechTurnProsodyTiming';

/**
 * SpeechTurnProsodyStopwatch - the working object of one turn analysis: runs
 * each substage under the monotonic clock and builds the immutable timing value.
 */
export class SpeechTurnProsodyStopwatch {
    private crepeMs = 0;
    private highFrequencyMs = 0;
    private otherMs = 0;
    private periodicityMs = 0;
    private syllablesMs = 0;

    public buildTiming(): SpeechTurnProsodyTiming {
        return new SpeechTurnProsodyTiming(
            this.crepeMs,
            this.periodicityMs,
            this.highFrequencyMs,
            this.syllablesMs,
            this.otherMs,
        );
    }

    public async timeCrepe<TResult>(run: () => Promise<TResult>): Promise<TResult> {
        const startedAtMs = SpeechTurnProsodyStopwatch.getNowMs();
        const result = await run();
        this.crepeMs = SpeechTurnProsodyStopwatch.getElapsedMsSince(startedAtMs);

        return result;
    }

    public timeHighFrequency<TResult>(run: () => TResult): TResult {
        const startedAtMs = SpeechTurnProsodyStopwatch.getNowMs();
        const result = run();
        this.highFrequencyMs = SpeechTurnProsodyStopwatch.getElapsedMsSince(startedAtMs);

        return result;
    }

    public timeOther<TResult>(run: () => TResult): TResult {
        const startedAtMs = SpeechTurnProsodyStopwatch.getNowMs();
        const result = run();
        this.otherMs = SpeechTurnProsodyStopwatch.getElapsedMsSince(startedAtMs);

        return result;
    }

    public async timePeriodicity<TResult>(run: () => Promise<TResult>): Promise<TResult> {
        const startedAtMs = SpeechTurnProsodyStopwatch.getNowMs();
        const result = await run();
        this.periodicityMs = SpeechTurnProsodyStopwatch.getElapsedMsSince(startedAtMs);

        return result;
    }

    public timeSyllables<TResult>(run: () => TResult): TResult {
        const startedAtMs = SpeechTurnProsodyStopwatch.getNowMs();
        const result = run();
        this.syllablesMs = SpeechTurnProsodyStopwatch.getElapsedMsSince(startedAtMs);

        return result;
    }

    private static getElapsedMsSince(startedAtMs: number): number {
        return Math.max(0, Math.round(SpeechTurnProsodyStopwatch.getNowMs() - startedAtMs));
    }

    private static getNowMs(): number {
        if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
            return performance.now();
        }

        return Date.now();
    }
}
