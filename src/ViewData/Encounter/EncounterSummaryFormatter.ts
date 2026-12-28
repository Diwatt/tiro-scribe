import type { EncounterSummary } from '@/Entity';

/** The clinical summary as the fiche displays it: its paragraphs, and how far
 * the map/merge persisted it. */
export class EncounterSummaryFormatter {
    public constructor(
        public readonly paragraphs: readonly string[],
        public readonly isComplete: boolean,
        public readonly nbBlocks: number,
    ) {}

    public static fromSummary(summary: EncounterSummary): EncounterSummaryFormatter {
        const paragraphs = summary
            .getText()
            .split(/\n\n+/)
            .map((paragraph) => paragraph.trim())
            .filter((paragraph) => paragraph !== '');

        return new EncounterSummaryFormatter(paragraphs, summary.isComplete, summary.getBlocks().length);
    }

    public hasParagraphs(): boolean {
        return this.paragraphs.length > 0;
    }

    /** The empty wording only belongs to a finished summary with no text: an in-progress summary already says so. */
    public shouldShowEmpty(): boolean {
        return this.isComplete && !this.hasParagraphs();
    }

    public shouldShowProgress(): boolean {
        return !this.isComplete;
    }
}
