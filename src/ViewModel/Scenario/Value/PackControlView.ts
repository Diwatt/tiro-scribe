/** The controls and notices of the loader screen: whether a run holds the pack,
 * what the buttons say and the notice or failure the run reports. */
export class PackControlView {
    public constructor(
        public readonly isRunning: boolean,
        public readonly ingestAllLabel: string | null,
        public readonly pauseActionLabel: string | null,
        public readonly noticeLabel: string | null,
        public readonly failureLabel: string | null,
        public readonly reloadLabel: string,
        public readonly resetLabel: string,
    ) {}
}
