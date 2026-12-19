/** How one picked job ended: the pass loop counts Ran, keeps looping on
 * Waiting and stops on Stopped or Idle. */
export enum StepJobRunResult {
    Ran = 'ran',
    Waiting = 'waiting',
    Stopped = 'stopped',
    Idle = 'idle',
}
