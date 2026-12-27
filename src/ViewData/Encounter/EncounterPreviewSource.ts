import type { Dayjs } from 'dayjs';

/**
 * EncounterPreviewSource - the encounter fields one home row is built from:
 * its identity, creation date, opening words and the attached subject's
 * identity (creation rank, optional memorable label, stable colour key).
 */
export class EncounterPreviewSource {
    public constructor(
        public readonly uuid: string,
        public readonly createdAt: Dayjs,
        public readonly excerpt: string,
        public readonly patientRank: number | null = null,
        public readonly memorableLabel: string | null = null,
        public readonly patientKey: string | null = null,
    ) {}
}
