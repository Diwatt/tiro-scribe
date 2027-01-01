/** The home queue panel: the running encounter's progress and the waiting count,
 * with the charge state that holds the pass. */
export class QueuePanelView {
    public constructor(
        public readonly nbWaiting: number,
        public readonly isCharging: boolean,
        public readonly runningPercent: number | null,
        public readonly runningTitle: string | null,
        public readonly runningDetail: string | null,
    ) {}
}
