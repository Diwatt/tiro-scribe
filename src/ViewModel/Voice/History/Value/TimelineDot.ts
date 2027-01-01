import type { PointTone } from './PointTone';

/** One encounter on the timeline, all measures together. */
export class TimelineDot {
    public constructor(
        public readonly encounterId: string,
        public readonly tone: PointTone,
    ) {}
}
