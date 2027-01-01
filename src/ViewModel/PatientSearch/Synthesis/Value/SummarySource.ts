import type { Dayjs } from 'dayjs';

/** One encounter's readable summary, kept as a synthesis source. */
export class SummarySource {
    public constructor(
        public readonly encounterId: string,
        public readonly createdAt: Dayjs,
        public readonly text: string,
    ) {}
}
