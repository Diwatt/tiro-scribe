import { WaitReason } from '@/Pipeline';
import { EncounterSummaryJobState } from '@/ViewModel/Encounter/Sheet/Value/EncounterJobStatus';
import { EncounterStanding } from '@/ViewModel/Encounter/Sheet/Value/EncounterStanding';
import { EncounterProgressLineKind } from '@/ViewModel/Encounter/Sheet/Value/EncounterProgressLine';
import { EncounterProgressLineFormatter } from '@/ViewModel/Encounter/Sheet/EncounterProgressLineFormatter';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';

const localization = new Localization();
const display = new EncounterProgressLineFormatter(localization);

const localized = (label: (translation: TranslationFunctions) => string): string => {
    return label(localization.getTranslationFunctions(localization.getLocale()));
};

const makeStanding = (options: Partial<Record<string, unknown>> = {}): EncounterStanding =>
    new EncounterStanding(
        (options.isReadable as boolean) ?? true,
        (options.isVoiceMeasured as boolean) ?? true,
        (options.isSummaryWritten as boolean) ?? true,
        (options.isAudioDestroyed as boolean) ?? false,
        (options.needsVoiceConfirmation as boolean) ?? false,
        (options.hasSpeech as boolean) ?? true,
        (options.summaryJob as EncounterSummaryJobState) ?? EncounterSummaryJobState.Missing,
        (options.waitReason as WaitReason | null) ?? null,
        (options.isCharging as boolean) ?? false,
    );

describe('EncounterProgressLineFormatter', () => {
    it('announces the voice to confirm before anything else', () => {
        const line = display.getProgressLine(makeStanding({ needsVoiceConfirmation: true }));

        expect(line?.kind).toBe(EncounterProgressLineKind.ConfirmVoice);
        expect(line?.title).toBe(localized((translation) => translation.encounterScreen.progressConfirmVoice()));
        expect(line?.detail).toBeNull();
    });

    it('reads what remains while the analysis runs', () => {
        const line = display.getProgressLine(makeStanding({ isVoiceMeasured: false, isSummaryWritten: false }));

        expect(line?.kind).toBe(EncounterProgressLineKind.Running);
        expect(line?.title).toBe(localized((translation) => translation.encounterScreen.progressRunning()));
        expect(line?.detail).toBe(localized((translation) => translation.encounterScreen.progressRemainingBoth()));
    });

    it('reads only the summary once the voice is measured', () => {
        const line = display.getProgressLine(makeStanding({ isVoiceMeasured: true, isSummaryWritten: false }));

        expect(line?.detail).toBe(localized((translation) => translation.encounterScreen.progressRemainingSummary()));
    });

    it('reads the charge wait while the phone is unplugged', () => {
        const line = display.getProgressLine(
            makeStanding({ isSummaryWritten: false, waitReason: WaitReason.BatteryLow, isCharging: false }),
        );

        expect(line?.kind).toBe(EncounterProgressLineKind.WaitingForCharge);
        expect(line?.title).toBe(localized((translation) => translation.encounterScreen.progressWaitingForCharge()));
    });

    it('reads a thermal pause', () => {
        const line = display.getProgressLine(
            makeStanding({ isSummaryWritten: false, waitReason: WaitReason.ThermalModerateOrWorse }),
        );

        expect(line?.kind).toBe(EncounterProgressLineKind.Paused);
        expect(line?.detail).toBe(localized((translation) => translation.encounterScreen.progressPausedDetail()));
    });

    it('reads a failed pass backoff as paused', () => {
        const line = display.getProgressLine(
            makeStanding({ isSummaryWritten: false, waitReason: WaitReason.ProcessingFailed }),
        );

        expect(line?.kind).toBe(EncounterProgressLineKind.Paused);
    });

    it('has no line once the voice is measured and no summary awaits', () => {
        expect(display.getProgressLine(makeStanding())).toBeNull();
    });
});
