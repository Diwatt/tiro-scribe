import type { EncounterPreviewSource } from './EncounterPreviewSource';

/** One recent encounter as listed on the encounters home. */
export class EncounterPreview {
    public constructor(
        public readonly id: string,
        public readonly patientName: string,
        public readonly patientInitial: string,
        public readonly when: string,
        public readonly excerpt: string,
        public readonly nbOutOfHabit: number = 0,
        public readonly patientKey: string = '',
        public readonly isAnalysisInProgress: boolean = false,
    ) {}

    public static fromSource(
        source: EncounterPreviewSource,
        patientName: string,
        patientInitial: string,
        when: string,
    ): EncounterPreview {
        return new EncounterPreview(
            source.uuid,
            patientName,
            patientInitial,
            when,
            source.excerpt,
            0,
            source.subject?.patientId ?? '',
            source.isAnalysisInProgress,
        );
    }
}
