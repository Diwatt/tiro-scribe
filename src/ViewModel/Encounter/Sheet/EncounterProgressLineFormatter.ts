import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import type { EncounterStanding } from '@/ViewModel/Encounter/Sheet/Value/EncounterStanding';
import { WaitReasonCategory } from '../../Queue/Value/WaitReasonCategory';
import { WaitReasonCategoryReader } from '../../Queue/WaitReasonCategoryReader';
import { EncounterProgressLine } from './Value/EncounterProgressLine';

/** EncounterProgressLineFormatter - the line under the encounter title while the analysis still holds. */
export class EncounterProgressLineFormatter {
    public constructor(private readonly localization: Localization) {}

    /** The voice to confirm wins over everything; null once the voice is measured and no summary awaits. */
    public getProgressLine(standing: EncounterStanding): EncounterProgressLine | null {
        const screen = this.localization.getLL().encounterScreen;
        if (standing.needsVoiceConfirmation) {
            return EncounterProgressLine.confirmVoice(screen.progressConfirmVoice());
        }
        if (standing.isVoiceMeasured && standing.isSummaryWritten) {
            return null;
        }
        const remaining = this.getRemainingLabel(standing);
        const category = WaitReasonCategoryReader.getCategory(standing.waitReason, standing.isCharging);
        if (category === WaitReasonCategory.CoolingDown || category === WaitReasonCategory.Retrying) {
            return EncounterProgressLine.paused(screen.progressPaused(), screen.progressPausedDetail());
        }
        if (category === WaitReasonCategory.WaitingForCharge) {
            return EncounterProgressLine.waitingForCharge(screen.progressWaitingForCharge(), remaining);
        }

        return EncounterProgressLine.running(screen.progressRunning(), remaining);
    }

    private getRemainingLabel(standing: EncounterStanding): string {
        const screen = this.localization.getLL().encounterScreen;
        if (!standing.isVoiceMeasured && !standing.isSummaryWritten) {
            return screen.progressRemainingBoth();
        }
        if (standing.isSummaryWritten) {
            return screen.progressRemainingVoice();
        }

        return screen.progressRemainingSummary();
    }
}

Container.register(
    EncounterProgressLineFormatter,
    () => new EncounterProgressLineFormatter(Container.get(Localization)),
);
