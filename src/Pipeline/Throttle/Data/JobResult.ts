/** How long one executed job ran and whether it succeeded: what the
 * finished-job report carries to the throttle. */
export class JobResult {
    public constructor(
        public readonly durationMs: number,
        public readonly succeeded: boolean,
    ) {}
}
