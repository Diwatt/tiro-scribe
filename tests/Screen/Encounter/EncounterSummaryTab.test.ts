import { Localization } from '@/Localization';
import {
    EncounterSummaryAction,
    EncounterSummaryKind,
    EncounterSummaryView,
} from '@/ViewModel/Encounter/Sheet/Value/EncounterSummaryView';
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

const collectLabels = (node: unknown): unknown[] => {
    if (node === null || node === undefined || typeof node !== 'object') {
        return [];
    }
    if (Array.isArray(node)) {
        return node.flatMap(collectLabels);
    }
    const element = node as { props?: Record<string, unknown> };
    const own = element.props?.label === undefined ? [] : [element.props.label];
    const child = element.props?.children === undefined ? [] : collectLabels(element.props.children);

    return [...own, ...child];
};

describe('EncounterSummaryView', () => {
    it('offers the summary preparation as the only main action', () => {
        const reading = new EncounterSummaryView(
            EncounterSummaryKind.OnDemand,
            LL.encounterScreen.summaryOnDemandTitle(),
            LL.encounterScreen.summaryOnDemandBody(),
            [],
            LL.encounterScreen.summaryOnDemandAction(),
            EncounterSummaryAction.Prepare,
        );

        expect(reading.hasAction()).toBe(true);
        expect(reading.isActionPrimary()).toBe(true);
    });

    it('reads ready once the summary shows or there is nothing to summarize', () => {
        const ready = new EncounterSummaryView(EncounterSummaryKind.Ready, null, null, ['paragraph']);
        const nothing = new EncounterSummaryView(EncounterSummaryKind.NothingToSummarize);
        const preparing = new EncounterSummaryView(EncounterSummaryKind.Preparing);
        const onDemand = new EncounterSummaryView(EncounterSummaryKind.OnDemand);

        expect(ready.isReady()).toBe(true);
        expect(nothing.isReady()).toBe(true);
        expect(preparing.isReady()).toBe(false);
        expect(onDemand.isReady()).toBe(false);
    });

    it('offers the other actions in outline only', () => {
        const retry = new EncounterSummaryView(
            EncounterSummaryKind.Failed,
            LL.encounterScreen.summaryFailedTitle(),
            LL.encounterScreen.summaryFailedBody(),
            [],
            LL.encounterScreen.summaryFailedAction(),
            EncounterSummaryAction.Retry,
        );
        const pending = new EncounterSummaryView(EncounterSummaryKind.Preparing);

        expect(retry.isActionPrimary()).toBe(false);
        expect(pending.hasAction()).toBe(false);
    });
});

describe('EncounterSummaryTab rendering', () => {
    it('shows the complete paragraphs and their origin note, without any action', () => {
        const reading = new EncounterSummaryView(
            EncounterSummaryKind.Ready,
            null,
            LL.encounterScreen.summaryOrigin(),
            ['Le patient dort mieux.', 'Il reprend le travail.'],
        );
        const element = EncounterSummaryTab({ summary: reading, onGenerate: jest.fn() });
        const texts = collectText(element);

        expect(texts).toContain('Le patient dort mieux.');
        expect(texts).toContain('Il reprend le travail.');
        expect(texts).toContain(LL.encounterScreen.summaryOrigin());
        expect(collectLabels(element)).toEqual([]);
    });

    it('shows the preparing card without any action', () => {
        const reading = new EncounterSummaryView(
            EncounterSummaryKind.Preparing,
            LL.encounterScreen.summaryPreparingTitle(),
            LL.encounterScreen.summaryPreparingBody(),
        );
        const element = EncounterSummaryTab({ summary: reading, onGenerate: jest.fn() });
        const texts = collectText(element);

        expect(texts).toContain(LL.encounterScreen.summaryPreparingTitle());
        expect(texts).toContain(LL.encounterScreen.summaryPreparingBody());
        expect(collectLabels(element)).toEqual([]);
    });

    it('shows the waiting card with its outline action', () => {
        const reading = new EncounterSummaryView(
            EncounterSummaryKind.WaitingForCharge,
            LL.encounterScreen.summaryWaitingTitle(),
            LL.encounterScreen.summaryWaitingBody(),
            [],
            LL.encounterScreen.summaryWaitingAction(),
            EncounterSummaryAction.PrepareNow,
        );
        const element = EncounterSummaryTab({ summary: reading, onGenerate: jest.fn() });
        const texts = collectText(element);

        expect(texts).toContain(LL.encounterScreen.summaryWaitingTitle());
        expect(texts).toContain(LL.encounterScreen.summaryWaitingBody());
        expect(collectLabels(element)).toContain(LL.encounterScreen.summaryWaitingAction());
    });

    it('shows the on-demand card with its primary action', () => {
        const reading = new EncounterSummaryView(
            EncounterSummaryKind.OnDemand,
            LL.encounterScreen.summaryOnDemandTitle(),
            LL.encounterScreen.summaryOnDemandBody(),
            [],
            LL.encounterScreen.summaryOnDemandAction(),
            EncounterSummaryAction.Prepare,
        );
        const element = EncounterSummaryTab({ summary: reading, onGenerate: jest.fn() });
        const texts = collectText(element);

        expect(texts).toContain(LL.encounterScreen.summaryOnDemandTitle());
        expect(texts).toContain(LL.encounterScreen.summaryOnDemandBody());
        expect(collectLabels(element)).toContain(LL.encounterScreen.summaryOnDemandAction());
    });

    it('shows the failed card with its retry action', () => {
        const reading = new EncounterSummaryView(
            EncounterSummaryKind.Failed,
            LL.encounterScreen.summaryFailedTitle(),
            LL.encounterScreen.summaryFailedBody(),
            [],
            LL.encounterScreen.summaryFailedAction(),
            EncounterSummaryAction.Retry,
        );
        const element = EncounterSummaryTab({ summary: reading, onGenerate: jest.fn() });
        const texts = collectText(element);

        expect(texts).toContain(LL.encounterScreen.summaryFailedTitle());
        expect(texts).toContain(LL.encounterScreen.summaryFailedBody());
        expect(collectLabels(element)).toContain(LL.encounterScreen.summaryFailedAction());
    });

    it('shows the nothing-to-summarize card without any action', () => {
        const reading = new EncounterSummaryView(
            EncounterSummaryKind.NothingToSummarize,
            LL.encounterScreen.summaryNothingTitle(),
            LL.encounterScreen.summaryNothingNoSpeechBody(),
        );
        const element = EncounterSummaryTab({ summary: reading, onGenerate: jest.fn() });
        const texts = collectText(element);

        expect(texts).toContain(LL.encounterScreen.summaryNothingTitle());
        expect(texts).toContain(LL.encounterScreen.summaryNothingNoSpeechBody());
        expect(collectLabels(element)).toEqual([]);
    });

    it('hides the action without a generate handler', () => {
        const reading = new EncounterSummaryView(
            EncounterSummaryKind.OnDemand,
            LL.encounterScreen.summaryOnDemandTitle(),
            LL.encounterScreen.summaryOnDemandBody(),
            [],
            LL.encounterScreen.summaryOnDemandAction(),
            EncounterSummaryAction.Prepare,
        );
        const element = EncounterSummaryTab({ summary: reading });

        expect(collectLabels(element)).toEqual([]);
    });
});
