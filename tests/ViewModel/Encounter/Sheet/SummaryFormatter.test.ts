import { WaitReason } from '@/Pipeline';
import { EncounterSummaryJobState } from '@/ViewModel/Encounter/Sheet/Value/EncounterJobStatus';
import { AnalysisSnapshot } from '@/ViewModel/Encounter/Sheet/Value/AnalysisSnapshot';
import { PassSnapshot } from '@/ViewModel/Encounter/Sheet/Value/PassSnapshot';
import { MissingSummary } from '@/ViewModel/Encounter/Sheet/Value/MissingSummary';
import { WrittenSummary } from '@/ViewModel/Encounter/Sheet/Value/WrittenSummary';
import { EncounterSummaryAction, EncounterSummaryKind } from '@/ViewModel/Encounter/Sheet/Value/SummaryContentView';
import { SummaryFormatter } from '@/ViewModel/Encounter/Sheet/SummaryFormatter';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { EncounterSummary } from '@/Entity';

const localization = new Localization();
const display = new SummaryFormatter(localization);

const localized = (label: (translation: TranslationFunctions) => string): string => {
    return label(localization.getTranslationFunctions(localization.getLocale()));
};

const makeSnapshot = (options: Partial<Record<string, unknown>> = {}): AnalysisSnapshot =>
    new AnalysisSnapshot(
        (options.isReadable as boolean) ?? true,
        (options.isVoiceMeasured as boolean) ?? true,
        (options.isSummaryWritten as boolean) ?? true,
        (options.isAudioDestroyed as boolean) ?? false,
        (options.needsVoiceConfirmation as boolean) ?? false,
        (options.hasSpeech as boolean) ?? true,
        new PassSnapshot(
            (options.summaryJob as EncounterSummaryJobState) ?? EncounterSummaryJobState.Missing,
            (options.waitReason as WaitReason | null) ?? null,
            (options.isCharging as boolean) ?? false,
            (options.progress as PassSnapshot['progress']) ?? null,
        ),
    );

describe('SummaryFormatter', () => {
    it('reads the complete summary paragraphs with their origin note', () => {
        const summary = new EncounterSummary({
            encounterId: 'encounter-1',
            text: 'Le patient dort mal.\n\nIl craint l\'abandon.',
            blocks: [],
            isComplete: true,
        });
        const reading = display.getSummaryView(new WrittenSummary(summary), makeSnapshot());

        expect(reading.kind).toBe(EncounterSummaryKind.Ready);
        expect(reading.paragraphs).toEqual(['Le patient dort mal.', 'Il craint l\'abandon.']);
        expect(reading.body).toBe(localized((translation) => translation.encounterScreen.summaryOrigin()));
    });

    it('says no speech was detected when the encounter holds none', () => {
        const reading = display.getSummaryView(new MissingSummary(), makeSnapshot({ hasSpeech: false }));

        expect(reading.kind).toBe(EncounterSummaryKind.NothingToSummarize);
        expect(reading.title).toBe(localized((translation) => translation.encounterScreen.summaryNothingTitle()));
        expect(reading.body).toBe(
            localized((translation) => translation.encounterScreen.summaryNothingNoSpeechBody()),
        );
    });

    it('says there is nothing to summarize when a complete summary is empty', () => {
        const summary = new EncounterSummary({ encounterId: 'encounter-1', text: '', blocks: [], isComplete: true });
        const reading = display.getSummaryView(new WrittenSummary(summary), makeSnapshot());

        expect(reading.kind).toBe(EncounterSummaryKind.NothingToSummarize);
        expect(reading.body).toBeNull();
    });

    it('offers to prepare the summary when nothing was queued', () => {
        const reading = display.getSummaryView(new MissingSummary(), makeSnapshot());

        expect(reading.kind).toBe(EncounterSummaryKind.OnDemand);
        expect(reading.action).toBe(EncounterSummaryAction.Prepare);
        expect(reading.isActionPrimary()).toBe(true);
        expect(reading.actionLabel).toBe(localized((translation) => translation.encounterScreen.summaryOnDemandAction()));
    });

    it('reads a queued summary as being prepared', () => {
        const reading = display.getSummaryView(
            new MissingSummary(),
            makeSnapshot({ summaryJob: EncounterSummaryJobState.Queued }),
        );

        expect(reading.kind).toBe(EncounterSummaryKind.Preparing);
        expect(reading.hasAction()).toBe(false);
    });

    it('reads a queued summary held by the charger as waiting for the next charge', () => {
        const reading = display.getSummaryView(
            new MissingSummary(),
            makeSnapshot({
                summaryJob: EncounterSummaryJobState.Queued,
                waitReason: WaitReason.ChargingRequired,
                isCharging: false,
            }),
        );

        expect(reading.kind).toBe(EncounterSummaryKind.WaitingForCharge);
        expect(reading.action).toBe(EncounterSummaryAction.PrepareNow);
        expect(reading.isActionPrimary()).toBe(false);
    });

    it('reads a summary that exhausted its retries as failed', () => {
        const reading = display.getSummaryView(
            new MissingSummary(),
            makeSnapshot({ summaryJob: EncounterSummaryJobState.Exhausted }),
        );

        expect(reading.kind).toBe(EncounterSummaryKind.Failed);
        expect(reading.action).toBe(EncounterSummaryAction.Retry);
        expect(reading.isActionPrimary()).toBe(false);
    });
});
