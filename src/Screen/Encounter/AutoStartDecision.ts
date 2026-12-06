/** One-shot auto-start decision of the recording screen: the effect re-runs
 * on every state change, so once the session stopped (idle again) it must
 * never re-trigger - the decision is consumed on the first pass that can
 * decide (a live session consumes without starting: reopened screen). */
export class AutoStartDecision {
    private consumed = false;

    /** Consuming predicate: answers true only on the first pass that can decide
     * (a live session consumes without starting: reopened screen) and never
     * again - a finished session, idle after its stop, cannot re-trigger. */
    public shouldStart(autoStart: boolean, isRecording: boolean, isPaused: boolean): boolean {
        if (this.consumed || !autoStart) {
            return false;
        }
        this.consumed = true;

        return !isRecording && !isPaused;
    }
}
