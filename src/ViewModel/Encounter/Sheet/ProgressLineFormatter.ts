import { Container } from '@/Core/Container';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import type { AnalysisStanding } from '@/ViewModel/Encounter/Sheet/Value/AnalysisStanding';
import { WaitReasonCategory } from '../../Queue/Value/WaitReasonCategory';
import { WaitReasonClassifier } from '../../Queue/WaitReasonClassifier';
import { ProgressLine } from './Value/ProgressLine';

/** ProgressLineFormatter - the line under the encounter title while the analysis still holds. */
export class ProgressLineFormatter {
    public constructor(private readonly localization: Localization) {}

    /** The voice to confirm wins over everything; null once the voice is measured and no summary awaits. */
    public getProgressLine(standing: AnalysisStanding): ProgressLine | null {
        if (standing.needsVoiceConfirmation) {
            return ProgressLine.confirmVoice(this.getEncounterScreen().progressConfirmVoice());
        }
        if (standing.isVoiceMeasured && standing.isSummaryWritten) {
            return null;
        }
        const waitingLine = this.getWaitingLine(standing);
        if (waitingLine !== null) {
            return waitingLine;
        }

        return this.getRunningLine(standing);
    }

    private getEncounterScreen(): TranslationFunctions['encounterScreen'] {
        return this.localization.getLL().encounterScreen;
    }

    /** The two running phases: transcription until readable, then the summary. */
    private getPhaseLine(standing: AnalysisStanding): ProgressLine | null {
        const progress = standing.progress;
        if (progress === null) {
            return null;
        }
        const remainingMs = progress.getRemainingMs();
        if (remainingMs <= 0) {
            return null;
        }
        const screen = this.getEncounterScreen();
        const percent = progress.getPercent();
        const minutes = screen.durationMinutes({ nb: Math.max(1, Math.ceil(remainingMs / 60_000)) });
        if (standing.isReadable) {
            return ProgressLine.running(screen.progressSummaryPhase({ percent }), screen.progressMinutesLeft({ minutes }));
        }

        return ProgressLine.running(
            screen.progressTranscriptionPhase({ percent }),
            screen.progressReadableIn({ minutes }),
        );
    }

    private getRemainingLabel(standing: AnalysisStanding): string {
        const screen = this.getEncounterScreen();
        if (!standing.isVoiceMeasured && !standing.isSummaryWritten) {
            return screen.progressRemainingBoth();
        }
        if (standing.isSummaryWritten) {
            return screen.progressRemainingVoice();
        }

        return screen.progressRemainingSummary();
    }

    private getRunningLine(standing: AnalysisStanding): ProgressLine {
        const phaseLine = this.getPhaseLine(standing);
        if (phaseLine !== null) {
            return phaseLine;
        }

        return ProgressLine.running(this.getEncounterScreen().progressRunning(), this.getRemainingLabel(standing));
    }

    private getWaitingLine(standing: AnalysisStanding): ProgressLine | null {
        const screen = this.getEncounterScreen();
        const category = WaitReasonClassifier.getCategory(standing.waitReason, standing.isCharging);
        if (category === WaitReasonCategory.CoolingDown || category === WaitReasonCategory.Retrying) {
            return ProgressLine.paused(screen.progressPaused(), screen.progressPausedDetail());
        }
        if (category === WaitReasonCategory.WaitingForCharge) {
            return ProgressLine.waitingForCharge(screen.progressWaitingForCharge(), this.getRemainingLabel(standing));
        }

        return null;
    }
}

Container.register(
    ProgressLineFormatter,
    () => new ProgressLineFormatter(Container.get(Localization)),
);
