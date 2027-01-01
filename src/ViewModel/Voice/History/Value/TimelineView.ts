import type { TimelineDot } from './TimelineDot';

/** The encounters as one line of dots, oldest first. */
export class TimelineView {
    public constructor(
        public readonly dots: readonly TimelineDot[],
        public readonly firstDateLabel: string,
        public readonly lastDateLabel: string,
        public readonly usualLabel: string,
        public readonly accessibilityLabel: string,
    ) {}
}
