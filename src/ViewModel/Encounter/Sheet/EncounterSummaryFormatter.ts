import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { EncounterSummaryJobState } from '@/ViewModel/Encounter/Sheet/Value/EncounterJobStatus';
import type { EncounterStanding } from '@/ViewModel/Encounter/Sheet/Value/EncounterStanding';
import type { EncounterSummaryContent } from '@/ViewModel/Encounter/Sheet/Value/EncounterSummaryContent';
import { EncounterSummaryVerdict } from '@/ViewModel/Encounter/Sheet/Value/EncounterSummaryVerdict';
import type { WrittenSummary } from '@/ViewModel/Encounter/Sheet/Value/WrittenSummary';
import { WaitReasonCategory } from '../../Queue/Value/WaitReasonCategory';
import { WaitReasonCategoryReader } from '../../Queue/WaitReasonCategoryReader';
import { SummaryContentView } from './Value/SummaryContentView';

/** EncounterSummaryFormatter - the summary tab's case: one message at a time. */
export class EncounterSummaryFormatter {
    public constructor(private readonly localization: Localization) {}

    public getSummaryView(summary: EncounterSummaryContent, standing: EncounterStanding): SummaryContentView {
        const screen = this.localization.getLL().encounterScreen;
        if (!standing.hasSpeech) {
            return SummaryContentView.nothing(screen.summaryNothingTitle(), screen.summaryNothingNoSpeechBody());
        }
        if (summary.verdict === EncounterSummaryVerdict.Written && summary.summary.isComplete) {
            return this.getCompleteView(summary);
        }

        return this.getPendingView(standing);
    }

    private getCompleteView(summary: WrittenSummary): SummaryContentView {
        const screen = this.localization.getLL().encounterScreen;
        const paragraphs = summary.summary.getParagraphs();
        if (paragraphs.length === 0) {
            return SummaryContentView.nothing(screen.summaryNothingTitle());
        }

        return SummaryContentView.ready(screen.summaryOrigin(), paragraphs);
    }

    private getPendingView(standing: EncounterStanding): SummaryContentView {
        const screen = this.localization.getLL().encounterScreen;
        if (standing.summaryJob === EncounterSummaryJobState.Missing) {
            return SummaryContentView.onDemand(
                screen.summaryOnDemandTitle(),
                screen.summaryOnDemandBody(),
                screen.summaryOnDemandAction(),
            );
        }
        if (standing.summaryJob === EncounterSummaryJobState.Exhausted) {
            return SummaryContentView.failed(
                screen.summaryFailedTitle(),
                screen.summaryFailedBody(),
                screen.summaryFailedAction(),
            );
        }
        const category = WaitReasonCategoryReader.getCategory(standing.waitReason, standing.isCharging);
        if (category === WaitReasonCategory.CoolingDown || category === WaitReasonCategory.WaitingForCharge) {
            return SummaryContentView.waitingForCharge(
                screen.summaryWaitingTitle(),
                screen.summaryWaitingBody(),
                screen.summaryWaitingAction(),
            );
        }

        return SummaryContentView.preparing(screen.summaryPreparingTitle(), screen.summaryPreparingBody());
    }
}

Container.register(EncounterSummaryFormatter, () => new EncounterSummaryFormatter(Container.get(Localization)));
