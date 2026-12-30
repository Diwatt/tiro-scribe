import {
    EncounterSummaryAction,
    EncounterSummaryKind,
    EncounterSummaryView,
} from '@/ViewModel/Encounter/Sheet/Value/EncounterSummaryView';

describe('EncounterSummaryView', () => {
    it('builds a failed summary with the retry action', () => {
        const reading = EncounterSummaryView.failed('Failed', 'Try again later', 'Retry');

        expect(reading.kind).toBe(EncounterSummaryKind.Failed);
        expect(reading.body).toBe('Try again later');
        expect(reading.action).toBe(EncounterSummaryAction.Retry);
        expect(reading.actionLabel).toBe('Retry');
    });

    it('builds a nothing-to-summarize reading without a body', () => {
        const reading = EncounterSummaryView.nothing('Nothing');

        expect(reading.kind).toBe(EncounterSummaryKind.NothingToSummarize);
        expect(reading.body).toBeNull();
    });

    it('builds a nothing-to-summarize reading with a body', () => {
        const reading = EncounterSummaryView.nothing('Nothing', 'No speech');

        expect(reading.body).toBe('No speech');
    });

    it('builds an on-demand summary with the prepare action', () => {
        const reading = EncounterSummaryView.onDemand('On demand', 'Prepare it', 'Prepare');

        expect(reading.kind).toBe(EncounterSummaryKind.OnDemand);
        expect(reading.action).toBe(EncounterSummaryAction.Prepare);
        expect(reading.actionLabel).toBe('Prepare');
    });

    it('builds a preparing summary without an action', () => {
        const reading = EncounterSummaryView.preparing('Preparing', 'Almost there');

        expect(reading.kind).toBe(EncounterSummaryKind.Preparing);
        expect(reading.hasAction()).toBe(false);
    });

    it('builds a ready summary with its origin and paragraphs', () => {
        const reading = EncounterSummaryView.ready('Summary', ['First paragraph']);

        expect(reading.kind).toBe(EncounterSummaryKind.Ready);
        expect(reading.body).toBe('Summary');
        expect(reading.paragraphs).toEqual(['First paragraph']);
    });

    it('builds a waiting-for-charge summary with the prepare-now action', () => {
        const reading = EncounterSummaryView.waitingForCharge('Waiting', 'Charge first', 'Prepare now');

        expect(reading.kind).toBe(EncounterSummaryKind.WaitingForCharge);
        expect(reading.action).toBe(EncounterSummaryAction.PrepareNow);
        expect(reading.actionLabel).toBe('Prepare now');
    });
});
