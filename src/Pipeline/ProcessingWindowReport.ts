import type { BackgroundProcessingSource } from './DeviceState/BackgroundProcessingFeed';

/**
 * ProcessingWindowReport - one closed background-processing window: the
 * source that opened it, how long it stayed open and how many units the
 * pipeline finished inside it. One report per window, journal-added by the
 * lifecycle and drained by a run harness into its metrics.
 */
export class ProcessingWindowReport {
    public constructor(
        public readonly source: BackgroundProcessingSource,
        public readonly durationMs: number,
        public readonly nbUnits: number,
    ) {}
}
