import type { LoadedEncounterPreview } from './LoadedEncounterPreview';

/** One recent encounter as listed on the encounters home. */
export class EncounterPreviewView {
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
        source: LoadedEncounterPreview,
        patientName: string,
        patientInitial: string,
        when: string,
    ): EncounterPreviewView {
        return new EncounterPreviewView(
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
