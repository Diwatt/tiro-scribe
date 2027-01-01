import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { EncounterSummaryJobState } from '@/ViewModel/Encounter/Sheet/Value/EncounterJobStatus';
import type { CurrentAnalysis } from '@/ViewModel/Encounter/Sheet/Value/CurrentAnalysis';
import type { LoadedSummary } from '@/ViewModel/Encounter/Sheet/Value/LoadedSummary';
import { SummaryVerdict } from '@/ViewModel/Encounter/Sheet/Value/SummaryVerdict';
import type { WrittenSummary } from '@/ViewModel/Encounter/Sheet/Value/WrittenSummary';
import { WaitReasonCategory } from '../../Queue/Value/WaitReasonCategory';
import { WaitReasonClassifier } from '../../Queue/WaitReasonClassifier';
import { SummaryContentView } from './Value/SummaryContentView';

/** SummaryFormatter - the summary tab's case: one message at a time. */
export class SummaryFormatter {
    public constructor(private readonly localization: Localization) {}

    public getSummaryView(summary: LoadedSummary, currentAnalysis: CurrentAnalysis): SummaryContentView {
        const screen = this.localization.getLL().encounterScreen;
        if (!currentAnalysis.hasSpeech) {
            return SummaryContentView.nothing(screen.summaryNothingTitle(), screen.summaryNothingNoSpeechBody());
        }
        if (summary.verdict === SummaryVerdict.Written && summary.summary.isComplete) {
            return this.getCompleteView(summary);
        }

        return this.getPendingView(currentAnalysis);
    }

    private getCompleteView(summary: WrittenSummary): SummaryContentView {
        const screen = this.localization.getLL().encounterScreen;
        const paragraphs = summary.summary.getParagraphs();
        if (paragraphs.length === 0) {
            return SummaryContentView.nothing(screen.summaryNothingTitle());
        }

        return SummaryContentView.ready(screen.summaryOrigin(), paragraphs);
    }

    private getPendingView(currentAnalysis: CurrentAnalysis): SummaryContentView {
        const screen = this.localization.getLL().encounterScreen;
        if (currentAnalysis.pass.summaryJob === EncounterSummaryJobState.Missing) {
            return SummaryContentView.onDemand(
                screen.summaryOnDemandTitle(),
                screen.summaryOnDemandBody(),
                screen.summaryOnDemandAction(),
            );
        }
        if (currentAnalysis.pass.summaryJob === EncounterSummaryJobState.Exhausted) {
            return SummaryContentView.failed(
                screen.summaryFailedTitle(),
                screen.summaryFailedBody(),
                screen.summaryFailedAction(),
            );
        }
        const category = WaitReasonClassifier.getCategory(currentAnalysis.pass.waitReason, currentAnalysis.pass.isCharging);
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

Container.register(SummaryFormatter, () => new SummaryFormatter(Container.get(Localization)));
