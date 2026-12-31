import type { Dayjs } from 'dayjs';

/** One source handed to the synthesis: an encounter, and the passage's time when it comes from a search. */
export class BasisSource {
    public constructor(
        public readonly encounterId: string,
        public readonly createdAt: Dayjs,
        public readonly startMs: number | null,
    ) {}
}
