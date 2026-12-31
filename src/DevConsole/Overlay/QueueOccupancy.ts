/**
 * QueueOccupancy - the overlay's per-status counters of the processing queue,
 * read from the queue repository on the dev side only.
 */
export class QueueOccupancy {
    public constructor(
        public readonly nbPending: number,
        public readonly nbRunning: number,
        public readonly nbFailed: number,
    ) {}
}
