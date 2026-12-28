import type { EncounterPreviewSource } from './EncounterPreviewSource';

/** One recent encounter as listed on the encounters home. */
export class EncounterPreview {
    public constructor(
        public readonly id: string,
        public readonly patientName: string,
        public readonly when: string,
        public readonly excerpt: string,
        public readonly nbOutOfHabit: number = 0,
        public readonly patientKey: string = '',
    ) {}

    public static fromSource(source: EncounterPreviewSource, patientName: string, when: string): EncounterPreview {
        return new EncounterPreview(source.uuid, patientName, when, source.excerpt, 0, source.patientKey ?? '');
    }

    public getInitial(): string {
        return this.patientName.trim().split(' ').pop()?.charAt(0).toUpperCase() ?? '';
    }
}
