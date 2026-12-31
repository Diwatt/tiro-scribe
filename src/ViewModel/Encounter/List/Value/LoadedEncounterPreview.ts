import type { Dayjs } from 'dayjs';
import type { EncounterPatient } from '@/Entity';

/**
 * LoadedEncounterPreview - the encounter fields one home row is built from:
 * its identity, creation date, opening words and the attached subject, plus
 * whether its analysis still runs.
 */
export class LoadedEncounterPreview {
    public constructor(
        public readonly uuid: string,
        public readonly createdAt: Dayjs,
        public readonly excerpt: string,
        public readonly subject: EncounterPatient | null = null,
        public readonly isAnalysisInProgress: boolean = false,
    ) {}
}
