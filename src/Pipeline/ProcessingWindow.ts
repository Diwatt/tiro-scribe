import type { BackgroundProcessingSource } from './DeviceState/BackgroundProcessingFeed';
import { ProcessingWindowReport } from './ProcessingWindowReport';

/**
 * ProcessingWindow - one open background-processing window. It counts every
 * unit a pass finished while it is in flight: a pass finishing after the
 * window closed still lands in its count, the interrupted pass included.
 */
export class ProcessingWindow {
    private nbUnits = 0;

    public constructor(
        private readonly source: BackgroundProcessingSource,
        private readonly openedAtMs: number,
    ) {}

    public addUnits(nbUnits: number): void {
        this.nbUnits += nbUnits;
    }

    /** Builds the report: the lifecycle calls it once the interrupted unit
     * settled, so the finished count is final - the duration runs from the
     * opening to the closing, not through the settle. */
    public close(closedAtMs: number): ProcessingWindowReport {
        return new ProcessingWindowReport(this.source, closedAtMs - this.openedAtMs, this.nbUnits);
    }
}
