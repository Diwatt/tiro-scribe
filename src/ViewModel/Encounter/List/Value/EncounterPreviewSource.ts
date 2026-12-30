import type { Dayjs } from 'dayjs';
import type { EncounterSubject } from '@/Entity';

/**
 * EncounterPreviewSource - the encounter fields one home row is built from:
 * its identity, creation date, opening words and the attached subject, plus
 * whether its analysis still runs.
 */
export class EncounterPreviewSource {
    public constructor(
        public readonly uuid: string,
        public readonly createdAt: Dayjs,
        public readonly excerpt: string,
        public readonly subject: EncounterSubject | null = null,
        public readonly isAnalysisInProgress: boolean = false,
    ) {}
}
