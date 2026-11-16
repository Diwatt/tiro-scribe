/**
 * NextTokenDecision – What one decode step emits: the picked token id and the
 * ln probability the model measured for it (the per-token confidence the
 * transcript segments aggregate). The rules engine holds ONE instance per
 * decode and rewrites it every step: consume the decision before the next
 * call, like the scores buffer.
 */
export class NextTokenDecision {
    /** Sentinel values until the first prepare(): a real token id (0 exists) must
     * never look already-filled. */
    public token = -1;
    public logProbability = -1;

    public prepare(token: number, logProbability: number): void {
        this.token = token;
        this.logProbability = logProbability;
    }
}
