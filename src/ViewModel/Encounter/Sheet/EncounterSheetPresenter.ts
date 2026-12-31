import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { EncounterProcessingStatusKind } from '@/Pipeline';
import type { AnalysisStanding } from '@/ViewModel/Encounter/Sheet/Value/AnalysisStanding';
import { VoiceVerdict } from '@/ViewModel/Encounter/Sheet/Value/VoiceVerdict';
import type { LoadedEncounter } from '@/ViewModel/Encounter/Sheet/Value/LoadedEncounter';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { ProgressLineFormatter } from '@/ViewModel/Encounter/Sheet/ProgressLineFormatter';
import { SummaryFormatter } from '@/ViewModel/Encounter/Sheet/SummaryFormatter';
import { TranscriptFormatter } from '@/ViewModel/Encounter/Sheet/TranscriptFormatter';
import { SpeakerTalkTimeline } from '@/ViewModel/Encounter/Sheet/Value/SpeakerTalkTimeline';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { SampleContent } from '@/ViewModel/Preview/SampleContent';
import { VoiceTabPresenter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceTabPresenter';
import { VoiceComparisonVerdict } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceComparisonVerdict';
import type { VoiceComparisonView } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceComparisonView';
import type { VoiceHistoryView } from '@/ViewModel/Voice/History/Value/VoiceHistoryView';
import { VoiceHistoryPresenter } from '@/ViewModel/Voice/History/VoiceHistoryPresenter';
import { HeadingView } from './Value/HeadingView';
import { EncounterSheetView } from './Value/EncounterSheetView';
import { SummaryTabView } from './Value/SummaryTabView';
import { TranscriptTabView } from './Value/TranscriptTabView';
import { VoiceTabView } from './Value/VoiceTabView';

/** EncounterSheetPresenter - assembles the whole encounter sheet view, section
 * by section, in one pure place. */
export class EncounterSheetPresenter {
    public constructor(
        private readonly localization: Localization,
        private readonly headingFormatter: EncounterHeadingFormatter,
        private readonly transcriptFormatter: TranscriptFormatter,
        private readonly progressFormatter: ProgressLineFormatter,
        private readonly summaryFormatter: SummaryFormatter,
        private readonly patientFormatter: PatientFormatter,
        private readonly voiceHistoryPresenter: VoiceHistoryPresenter,
        private readonly voiceTabPresenter: VoiceTabPresenter,
        private readonly sampleContent: SampleContent,
    ) {}

    public getFailureMessage(): string {
        return this.localization.getLL().encounterScreen.loadFailed();
    }

    public getView(loaded: LoadedEncounter, standing: AnalysisStanding, focusStartMs: number): EncounterSheetView {
        const encounter = loaded.encounter;
        const subject = loaded.subject;
        const patientName = this.patientFormatter.getSubjectName(subject);
        const lines = this.transcriptFormatter.getLines(loaded.speechTurns, patientName);
        const voice = this.getVoiceView(loaded, standing);
        const summary = this.summaryFormatter.getSummaryView(loaded.summary, standing);
        const nbVoiceChanges =
            voice.comparison.verdict === VoiceComparisonVerdict.Compared ? voice.comparison.changes.length : 0;
        const notReadyLabel = this.localization.getLL().encounterScreen.tabNotReady();
        const patientActionLabel =
            subject === null ? null : this.localization.getLL().encounterScreen.openPatientLabel();

        return new EncounterSheetView(
            new HeadingView(
                patientName,
                subject === null ? patientName : subject.patientId,
                this.patientFormatter.getInitial(patientName),
                patientActionLabel,
                this.headingFormatter.getTitle(encounter.getCreatedAt()),
                this.headingFormatter.getDuration(encounter.getTotalDuration()),
                loaded.encounterRank === null ? null : this.headingFormatter.getRank(loaded.encounterRank),
                this.headingFormatter.getDeviceTag(standing),
                this.headingFormatter.getRecoveryNotice(encounter.getRecoveryStatus()),
            ),
            this.progressFormatter.getProgressLine(standing),
            this.getVoiceChangesBanner(nbVoiceChanges),
            standing.isReadable,
            new TranscriptTabView(
                lines,
                SpeakerTalkTimeline.of(loaded.speechTurns, encounter.getTotalDuration()),
                this.transcriptFormatter.getTimingNote(lines),
                this.transcriptFormatter.getFocusLineId(lines, focusStartMs),
            ),
            new VoiceTabView(
                voice.comparison,
                voice.history,
                subject !== null,
                nbVoiceChanges > 0 ? String(nbVoiceChanges) : null,
                standing.isVoiceMeasured ? null : notReadyLabel,
            ),
            // TODO(data): the notes row opens to every build once DraftStore is persisted (DESIGN.md 2.9).
            new SummaryTabView(summary, summary.isReady() ? null : notReadyLabel, this.sampleContent.isShown()),
        );
    }

    private getVoiceChangesBanner(nbVoiceChanges: number): string | null {
        if (nbVoiceChanges === 0) {
            return null;
        }
        const voiceTab = this.localization.getLL().voiceTab;

        return nbVoiceChanges === 1 ? voiceTab.bannerOne() : voiceTab.bannerMany({ count: nbVoiceChanges });
    }

    private getVoiceView(
        loaded: LoadedEncounter,
        standing: AnalysisStanding,
    ): { comparison: VoiceComparisonView; history: VoiceHistoryView | null } {
        const voice = loaded.voice;
        if (voice.verdict === VoiceVerdict.Measured) {
            return {
                comparison: this.voiceTabPresenter.getView(voice.prosody, voice.history),
                history: this.voiceHistoryPresenter.getView(loaded.subject, voice.history),
            };
        }
        const isProcessing =
            !standing.isVoiceMeasured && loaded.queue.status !== EncounterProcessingStatusKind.Transcribed;

        return { comparison: this.voiceTabPresenter.getView(null, null, isProcessing), history: null };
    }
}

Container.register(
    EncounterSheetPresenter,
    () =>
        new EncounterSheetPresenter(
            Container.get(Localization),
            Container.get(EncounterHeadingFormatter),
            Container.get(TranscriptFormatter),
            Container.get(ProgressLineFormatter),
            Container.get(SummaryFormatter),
            Container.get(PatientFormatter),
            Container.get(VoiceHistoryPresenter),
            Container.get(VoiceTabPresenter),
            Container.get(SampleContent),
        ),
);
