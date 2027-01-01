import { Container } from '@/Core/Container';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import type { AnalysisSnapshot } from '@/ViewModel/Encounter/Sheet/Value/AnalysisSnapshot';
import { WaitReasonCategory } from '../../Queue/Value/WaitReasonCategory';
import { WaitReasonClassifier } from '../../Queue/WaitReasonClassifier';
import { ProgressLine } from './Value/ProgressLine';

/** ProgressLineFormatter - the line under the encounter title while the analysis still holds. */
export class ProgressLineFormatter {
    public constructor(private readonly localization: Localization) {}

    /** The voice to confirm wins over everything; null once the voice is measured and no summary awaits. */
    public getProgressLine(snapshot: AnalysisSnapshot): ProgressLine | null {
        if (snapshot.needsVoiceConfirmation) {
            return ProgressLine.confirmVoice(this.getEncounterScreen().progressConfirmVoice());
        }
        if (snapshot.isVoiceMeasured && snapshot.isSummaryWritten) {
            return null;
        }
        const waitingLine = this.getWaitingLine(snapshot);
        if (waitingLine !== null) {
            return waitingLine;
        }

        return this.getRunningLine(snapshot);
    }

    private getEncounterScreen(): TranslationFunctions['encounterScreen'] {
        return this.localization.getLL().encounterScreen;
    }

    /** The two running phases: transcription until readable, then the summary. */
    private getPhaseLine(snapshot: AnalysisSnapshot): ProgressLine | null {
        const progress = snapshot.pass.progress;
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
        if (snapshot.isReadable) {
            return ProgressLine.running(screen.progressSummaryPhase({ percent }), screen.progressMinutesLeft({ minutes }));
        }

        return ProgressLine.running(
            screen.progressTranscriptionPhase({ percent }),
            screen.progressReadableIn({ minutes }),
        );
    }

    private getRemainingLabel(snapshot: AnalysisSnapshot): string {
        const screen = this.getEncounterScreen();
        if (!snapshot.isVoiceMeasured && !snapshot.isSummaryWritten) {
            return screen.progressRemainingBoth();
        }
        if (snapshot.isSummaryWritten) {
            return screen.progressRemainingVoice();
        }

        return screen.progressRemainingSummary();
    }

    private getRunningLine(snapshot: AnalysisSnapshot): ProgressLine {
        const phaseLine = this.getPhaseLine(snapshot);
        if (phaseLine !== null) {
            return phaseLine;
        }

        return ProgressLine.running(this.getEncounterScreen().progressRunning(), this.getRemainingLabel(snapshot));
    }

    private getWaitingLine(snapshot: AnalysisSnapshot): ProgressLine | null {
        const screen = this.getEncounterScreen();
        const category = WaitReasonClassifier.getCategory(snapshot.pass.waitReason, snapshot.pass.isCharging);
        if (category === WaitReasonCategory.CoolingDown || category === WaitReasonCategory.Retrying) {
            return ProgressLine.paused(screen.progressPaused(), screen.progressPausedDetail());
        }
        if (category === WaitReasonCategory.WaitingForCharge) {
            return ProgressLine.waitingForCharge(screen.progressWaitingForCharge(), this.getRemainingLabel(snapshot));
        }

        return null;
    }
}

Container.register(
    ProgressLineFormatter,
    () => new ProgressLineFormatter(Container.get(Localization)),
);
