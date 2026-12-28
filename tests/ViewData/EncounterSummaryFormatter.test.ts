import { EncounterSummary, SummaryBlock } from '@/Entity';
import { EncounterSummaryFormatter } from '@/ViewData/Encounter/EncounterSummaryFormatter';

describe('EncounterSummaryFormatter.fromSummary', () => {
    it('splits the stored summary into trimmed non-empty paragraphs', () => {
        const summary = new EncounterSummary({
            encounterId: 'encounter-1',
            text: ' Le patient dort mal. \n\n\n  Il craint l\'abandon.  \n\n',
            blocks: [],
            isComplete: true,
        });

        const formatter = EncounterSummaryFormatter.fromSummary(summary);

        expect(formatter.paragraphs).toEqual(['Le patient dort mal.', 'Il craint l\'abandon.']);
        expect(formatter.isComplete).toBe(true);
        expect(formatter.nbBlocks).toBe(0);
    });

    it('reports an incomplete summary with its map block count', () => {
        const summary = new EncounterSummary({
            encounterId: 'encounter-1',
            blocks: [new SummaryBlock(0, 0, 60_000, 'premier'), new SummaryBlock(1, 60_000, 120_000, 'second')],
            isComplete: false,
        });

        const formatter = EncounterSummaryFormatter.fromSummary(summary);

        expect(formatter.paragraphs).toEqual([]);
        expect(formatter.isComplete).toBe(false);
        expect(formatter.nbBlocks).toBe(2);
    });
});
