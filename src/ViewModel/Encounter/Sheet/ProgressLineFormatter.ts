import { Container } from '@/Core/Container';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import type { CurrentAnalysis } from '@/ViewModel/Encounter/Sheet/Value/CurrentAnalysis';
import { WaitReasonCategory } from '../../Queue/Value/WaitReasonCategory';
import { WaitReasonClassifier } from '../../Queue/WaitReasonClassifier';
import { ProgressLine } from './Value/ProgressLine';

/** ProgressLineFormatter - the line under the encounter title while the analysis still holds. */
export class ProgressLineFormatter {
    public constructor(private readonly localization: Localization) {}

    /** The voice to confirm wins over everything; null once the voice is measured and no summary awaits. */
    public getProgressLine(currentAnalysis: CurrentAnalysis): ProgressLine | null {
        if (currentAnalysis.needsVoiceConfirmation) {
            return ProgressLine.confirmVoice(this.getEncounterScreen().progressConfirmVoice());
        }
        if (currentAnalysis.isVoiceMeasured && currentAnalysis.isSummaryWritten) {
            return null;
        }
        const waitingLine = this.getWaitingLine(currentAnalysis);
        if (waitingLine !== null) {
            return waitingLine;
        }

        return this.getRunningLine(currentAnalysis);
    }

    private getEncounterScreen(): TranslationFunctions['encounterScreen'] {
        return this.localization.getLL().encounterScreen;
    }

    /** The two running phases: transcription until readable, then the summary. */
    private getPhaseLine(currentAnalysis: CurrentAnalysis): ProgressLine | null {
        const progress = currentAnalysis.pass.progress;
        if (progress === null) {
            return null;
        }
        const remainingMs = progress.getRemainingMs();
        if (remainingMs <= 0) {
            return null;
        }
        const screen = this.getEncounterScreen();
        const percent = progress.getPercent();
        const minutes = Math.max(1, Math.ceil(remainingMs / 60_000));
        if (currentAnalysis.isReadable) {
            return ProgressLine.running(screen.progressSummaryPhase({ percent }), screen.progressMinutesLeft({ minutes }));
        }

        return ProgressLine.running(
            screen.progressTranscriptionPhase({ percent }),
            screen.progressReadableIn({ minutes }),
        );
    }

    private getRemainingLabel(currentAnalysis: CurrentAnalysis): string {
        const screen = this.getEncounterScreen();
        if (!currentAnalysis.isVoiceMeasured && !currentAnalysis.isSummaryWritten) {
            return screen.progressRemainingBoth();
        }
        if (currentAnalysis.isSummaryWritten) {
            return screen.progressRemainingVoice();
        }

        return screen.progressRemainingSummary();
    }

    private getRunningLine(currentAnalysis: CurrentAnalysis): ProgressLine {
        const phaseLine = this.getPhaseLine(currentAnalysis);
        if (phaseLine !== null) {
            return phaseLine;
        }

        return ProgressLine.running(this.getEncounterScreen().progressRunning(), this.getRemainingLabel(currentAnalysis));
    }

    private getWaitingLine(currentAnalysis: CurrentAnalysis): ProgressLine | null {
        const screen = this.getEncounterScreen();
        const category = WaitReasonClassifier.getCategory(currentAnalysis.pass.waitReason, currentAnalysis.pass.isCharging);
        if (category === WaitReasonCategory.CoolingDown || category === WaitReasonCategory.Retrying) {
            return ProgressLine.paused(screen.progressPaused(), screen.progressPausedDetail());
        }
        if (category === WaitReasonCategory.WaitingForCharge) {
            return ProgressLine.waitingForCharge(screen.progressWaitingForCharge(), this.getRemainingLabel(currentAnalysis));
        }

        return null;
    }
}

Container.register(
    ProgressLineFormatter,
    () => new ProgressLineFormatter(Container.get(Localization)),
);
