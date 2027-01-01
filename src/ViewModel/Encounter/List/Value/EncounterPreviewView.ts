import type { LoadedEncounterPreview } from './LoadedEncounterPreview';
import { PreviewBadge } from './PreviewBadge';

/** One recent encounter as listed on the encounters home. */
export class EncounterPreviewView {
    public constructor(
        public readonly id: string,
        public readonly patientName: string,
        public readonly patientInitial: string,
        public readonly when: string,
        public readonly excerpt: string,
        public readonly badge: PreviewBadge = PreviewBadge.NONE,
        public readonly patientKey: string = '',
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
            new PreviewBadge(source.isAnalysisInProgress),
            source.subject?.patientId ?? '',
        );
    }
}
