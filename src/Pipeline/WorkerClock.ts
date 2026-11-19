/** The time the worker needs: measure a granted unit's duration for the
 * budget report. The budget owns its own clock type; the worker only
 * measures. */
export interface WorkerClock {
    getNowMs(): number;
}
