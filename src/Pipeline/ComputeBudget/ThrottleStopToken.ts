/**
 * ThrottleStopToken - the cooperative stop the scheduler hands to the running
 * step: requestStop() is called when the recording starts (or the queue is
 * otherwise asked to stop) and the step checks it between units, so a running
 * window finishes and the next one never starts. The step leaves its cursor at
 * the finished unit: the replay resumes exactly there.
 */
export class ThrottleStopToken {
    private _isStopRequested = false;

    public requestStop(): void {
        this._isStopRequested = true;
    }

    public isStopRequested(): boolean {
        return this._isStopRequested;
    }
}
