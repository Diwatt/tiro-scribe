import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { EncounterProgress, EncounterProgressInput, WaitReason } from '@/Pipeline';
import { EncounterSummaryJobState } from '@/ViewModel/Encounter/Sheet/Value/EncounterJobStatus';
import { AnalysisStanding } from '@/ViewModel/Encounter/Sheet/Value/AnalysisStanding';
import { PassStanding } from '@/ViewModel/Encounter/Sheet/Value/PassStanding';
import { ProgressLineKind } from '@/ViewModel/Encounter/Sheet/Value/ProgressLine';
import { ProgressLineFormatter } from '@/ViewModel/Encounter/Sheet/ProgressLineFormatter';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';

const localization = new Localization();
const display = new ProgressLineFormatter(localization);

const localized = (label: (translation: TranslationFunctions) => string): string => {
    return label(localization.getTranslationFunctions(localization.getLocale()));
};

const makeStanding = (options: Partial<Record<string, unknown>> = {}): AnalysisStanding =>
    new AnalysisStanding(
        (options.isReadable as boolean) ?? true,
        (options.isVoiceMeasured as boolean) ?? true,
        (options.isSummaryWritten as boolean) ?? true,
        (options.isAudioDestroyed as boolean) ?? false,
        (options.needsVoiceConfirmation as boolean) ?? false,
        (options.hasSpeech as boolean) ?? true,
        new PassStanding(
            (options.summaryJob as EncounterSummaryJobState) ?? EncounterSummaryJobState.Missing,
            (options.waitReason as WaitReason | null) ?? null,
            (options.isCharging as boolean) ?? false,
            (options.progress as PassStanding['progress']) ?? null,
        ),
    );

const makeProgress = (offset: number, nbSegments: number, expectedMs: number): EncounterProgress =>
    EncounterProgress.fromQueueItems(
        [
            new QueueItem({
                encounterId: 'encounter-1',
                step: StepKey.Asr,
                cursorUnit: CursorUnit.SegmentIndex,
                processingOffset: offset,
                status: QueueItemStatus.Pending,
            }),
        ],
        new EncounterProgressInput(60_000, nbSegments).withExpectedMsByStep(new Map([[StepKey.Asr, expectedMs]])),
    );

describe('ProgressLineFormatter', () => {
    it('announces the voice to confirm before anything else', () => {
        const line = display.getProgressLine(makeStanding({ needsVoiceConfirmation: true }));

        expect(line?.kind).toBe(ProgressLineKind.ConfirmVoice);
        expect(line?.title).toBe(localized((translation) => translation.encounterScreen.progressConfirmVoice()));
        expect(line?.detail).toBeNull();
    });

    it('reads what remains while the analysis runs', () => {
        const line = display.getProgressLine(makeStanding({ isVoiceMeasured: false, isSummaryWritten: false }));

        expect(line?.kind).toBe(ProgressLineKind.Running);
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

        expect(line?.kind).toBe(ProgressLineKind.WaitingForCharge);
        expect(line?.title).toBe(localized((translation) => translation.encounterScreen.progressWaitingForCharge()));
    });

    it('reads a thermal pause', () => {
        const line = display.getProgressLine(
            makeStanding({ isSummaryWritten: false, waitReason: WaitReason.ThermalModerateOrWorse }),
        );

        expect(line?.kind).toBe(ProgressLineKind.Paused);
        expect(line?.detail).toBe(localized((translation) => translation.encounterScreen.progressPausedDetail()));
    });

    it('reads a failed pass backoff as paused', () => {
        const line = display.getProgressLine(
            makeStanding({ isSummaryWritten: false, waitReason: WaitReason.ProcessingFailed }),
        );

        expect(line?.kind).toBe(ProgressLineKind.Paused);
    });

    it('reads the transcription phase with its percent and remaining minutes', () => {
        const line = display.getProgressLine(
            makeStanding({
                isReadable: false,
                isVoiceMeasured: false,
                isSummaryWritten: false,
                progress: makeProgress(3, 5, 300_000),
            }),
        );

        expect(line?.kind).toBe(ProgressLineKind.Running);
        expect(line?.title).toBe(localized((translation) => translation.encounterScreen.progressTranscriptionPhase({ percent: 60 })));
        expect(line?.detail).toBe(localized((translation) => translation.encounterScreen.progressReadableIn({ minutes: 2 })));
    });

    it('reads the summary phase once the encounter is readable', () => {
        const line = display.getProgressLine(
            makeStanding({
                isReadable: true,
                isVoiceMeasured: false,
                isSummaryWritten: false,
                progress: makeProgress(2, 5, 1_200_000),
            }),
        );

        expect(line?.kind).toBe(ProgressLineKind.Running);
        expect(line?.title).toBe(localized((translation) => translation.encounterScreen.progressSummaryPhase({ percent: 40 })));
        expect(line?.detail).toBe(localized((translation) => translation.encounterScreen.progressMinutesLeft({ minutes: 12 })));
    });

    it('has no line once the voice is measured and no summary awaits', () => {
        expect(display.getProgressLine(makeStanding())).toBeNull();
    });
});
