import { Localization } from '@/Localization';
import { EncounterSummaryFormatter } from '@/ViewData/Encounter/EncounterSummaryFormatter';
import { EncounterSummaryTab } from '@/Screen/Encounter/Detail/EncounterSummaryTab';

const LL = new Localization().getLL();

const collectText = (node: unknown): string[] => {
    if (typeof node === 'string') {
        return [node];
    }
    if (Array.isArray(node)) {
        return node.flatMap(collectText);
    }
    if (node !== null && typeof node === 'object' && 'props' in node) {
        return collectText((node as { props: { children?: unknown } }).props.children);
    }

    return [];
};

describe('EncounterSummaryFormatter tab states', () => {
    it('shows only the progress wording while in progress without paragraphs', () => {
        const summary = new EncounterSummaryFormatter([], false, 2);

        expect(summary.shouldShowProgress()).toBe(true);
        expect(summary.shouldShowEmpty()).toBe(false);
        expect(summary.hasParagraphs()).toBe(false);
    });

    it('shows the empty wording for a complete summary without paragraphs', () => {
        const summary = new EncounterSummaryFormatter([], true, 0);

        expect(summary.shouldShowProgress()).toBe(false);
        expect(summary.shouldShowEmpty()).toBe(true);
    });

    it('keeps the paragraphs without the empty wording once a complete summary has text', () => {
        const summary = new EncounterSummaryFormatter(['Le patient dort mieux.'], true, 1);

        expect(summary.hasParagraphs()).toBe(true);
        expect(summary.shouldShowProgress()).toBe(false);
        expect(summary.shouldShowEmpty()).toBe(false);
    });

    it('shows progress and paragraphs together while the rest is being written', () => {
        const summary = new EncounterSummaryFormatter(['Le patient dort mieux.'], false, 3);

        expect(summary.hasParagraphs()).toBe(true);
        expect(summary.shouldShowProgress()).toBe(true);
        expect(summary.shouldShowEmpty()).toBe(false);
    });
});

describe('EncounterSummaryTab rendering', () => {
    it('shows the progress wording alone while no paragraph exists yet', () => {
        const texts = collectText(EncounterSummaryTab({ summary: new EncounterSummaryFormatter([], false, 2) }));

        expect(texts).toContain(LL.encounterScreen.summaryInProgress({ count: 2 }));
        expect(texts).not.toContain(LL.encounterScreen.summaryEmpty());
    });

    it('shows the empty wording once a complete summary has no paragraph', () => {
        const texts = collectText(EncounterSummaryTab({ summary: new EncounterSummaryFormatter([], true, 0) }));

        expect(texts).toContain(LL.encounterScreen.summaryEmpty());
    });

    it('shows the paragraphs and never the empty wording when they exist', () => {
        const texts = collectText(
            EncounterSummaryTab({ summary: new EncounterSummaryFormatter(['Le patient dort mieux.'], false, 2) }),
        );

        expect(texts).toContain('Le patient dort mieux.');
        expect(texts).toContain(LL.encounterScreen.summaryInProgress({ count: 2 }));
        expect(texts).not.toContain(LL.encounterScreen.summaryEmpty());
    });

    it('shows the empty wording and the generate button without any summary', () => {
        const element = EncounterSummaryTab({ summary: null, onGenerate: jest.fn() });

        expect(collectText(element)).toContain(LL.encounterScreen.summaryEmpty());
    });
});
