/** One recent encounter as listed on the encounters home. */
export class EncounterPreview {
    private constructor(
        public readonly id: string,
        public readonly subjectName: string,
        public readonly when: string,
        public readonly excerpt: string,
    ) {}

    public static create(id: string, subjectName: string, when: string, excerpt: string): EncounterPreview {
        return new EncounterPreview(id, subjectName, when, excerpt);
    }

    public getInitial(): string {
        return this.subjectName.trim().split(' ').pop()?.charAt(0).toUpperCase() ?? '';
    }
}
