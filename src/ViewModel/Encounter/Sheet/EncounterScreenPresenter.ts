import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { EncounterProcessingStatusKind } from '@/Pipeline';
import type { EncounterStanding } from '@/ViewModel/Encounter/Sheet/Value/EncounterStanding';
import { EncounterVoiceVerdict } from '@/ViewModel/Encounter/Sheet/Value/EncounterVoiceVerdict';
import type { LoadedEncounter } from '@/ViewModel/Encounter/Sheet/Value/LoadedEncounter';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { EncounterProgressLineFormatter } from '@/ViewModel/Encounter/Sheet/EncounterProgressLineFormatter';
import { EncounterSummaryFormatter } from '@/ViewModel/Encounter/Sheet/EncounterSummaryFormatter';
import { EncounterTranscriptFormatter } from '@/ViewModel/Encounter/Sheet/EncounterTranscriptFormatter';
import { SpeakerTalkTimeline } from '@/ViewModel/Encounter/Sheet/Value/SpeakerTalkTimeline';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { VoiceTabPresenter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceTabPresenter';
import { VoiceComparisonVerdict } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceComparisonVerdict';
import type { VoiceComparisonView } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceComparisonView';
import type { VoiceHistoryView } from '@/ViewModel/Voice/History/Value/VoiceHistoryView';
import { VoiceHistoryPresenter } from '@/ViewModel/Voice/History/VoiceHistoryPresenter';
import { EncounterHeadingView } from './Value/EncounterHeadingView';
import { EncounterScreenView } from './Value/EncounterScreenView';
import { EncounterSummaryTabView } from './Value/EncounterSummaryTabView';
import { EncounterTranscriptTabView } from './Value/EncounterTranscriptTabView';
import { EncounterVoiceTabView } from './Value/EncounterVoiceTabView';

/** EncounterScreenPresenter - assembles the whole encounter fiche view, section
 * by section, in one pure place. */
export class EncounterScreenPresenter {
    public constructor(
        private readonly localization: Localization,
        private readonly headingFormatter: EncounterHeadingFormatter,
        private readonly transcriptFormatter: EncounterTranscriptFormatter,
        private readonly progressFormatter: EncounterProgressLineFormatter,
        private readonly summaryFormatter: EncounterSummaryFormatter,
        private readonly patientFormatter: PatientFormatter,
        private readonly voiceHistoryPresenter: VoiceHistoryPresenter,
        private readonly voiceTabPresenter: VoiceTabPresenter,
    ) {}

    public getFailureMessage(): string {
        return this.localization.getLL().encounterScreen.loadFailed();
    }

    public getView(loaded: LoadedEncounter, standing: EncounterStanding, focusStartMs: number): EncounterScreenView {
        const encounter = loaded.encounter;
        const subject = loaded.subject;
        const lines = this.transcriptFormatter.getLines(loaded.speechTurns);
        const patientName = this.patientFormatter.getSubjectName(subject);
        const voice = this.getVoiceView(loaded, standing);
        const summary = this.summaryFormatter.getSummaryView(loaded.summary, standing);
        const nbVoiceChanges =
            voice.comparison.verdict === VoiceComparisonVerdict.Compared ? voice.comparison.changes.length : 0;
        const notReadyLabel = this.localization.getLL().encounterScreen.tabNotReady();

        return new EncounterScreenView(
            new EncounterHeadingView(
                patientName,
                subject === null ? patientName : subject.patientId,
                this.patientFormatter.getInitial(patientName),
                this.headingFormatter.getTitle(encounter.getCreatedAt()),
                this.headingFormatter.getDuration(encounter.getTotalDuration()),
                loaded.encounterRank === null ? null : this.headingFormatter.getRank(loaded.encounterRank),
                this.headingFormatter.getDeviceTag(standing),
                this.headingFormatter.getRecoveryNotice(encounter.getRecoveryStatus()),
            ),
            this.progressFormatter.getProgressLine(standing),
            this.getVoiceChangesBanner(nbVoiceChanges),
            standing.isReadable,
            new EncounterTranscriptTabView(
                lines,
                SpeakerTalkTimeline.of(loaded.speechTurns, encounter.getTotalDuration()),
                this.transcriptFormatter.getTimingNote(lines),
                this.transcriptFormatter.getFocusLineId(lines, focusStartMs),
            ),
            new EncounterVoiceTabView(
                voice.comparison,
                voice.history,
                subject !== null,
                nbVoiceChanges > 0 ? String(nbVoiceChanges) : null,
                standing.isVoiceMeasured ? null : notReadyLabel,
            ),
            new EncounterSummaryTabView(summary, summary.isReady() ? null : notReadyLabel),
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
        standing: EncounterStanding,
    ): { comparison: VoiceComparisonView; history: VoiceHistoryView | null } {
        const voice = loaded.voice;
        if (voice.verdict === EncounterVoiceVerdict.Measured) {
            return {
                comparison: this.voiceTabPresenter.build(voice.prosody, false),
                history: this.voiceHistoryPresenter.getView(loaded.subject, voice.history),
            };
        }
        const isProcessing =
            !standing.isVoiceMeasured && loaded.queue.status !== EncounterProcessingStatusKind.Transcribed;

        return { comparison: this.voiceTabPresenter.build(null, isProcessing), history: null };
    }
}

Container.register(
    EncounterScreenPresenter,
    () =>
        new EncounterScreenPresenter(
            Container.get(Localization),
            Container.get(EncounterHeadingFormatter),
            Container.get(EncounterTranscriptFormatter),
            Container.get(EncounterProgressLineFormatter),
            Container.get(EncounterSummaryFormatter),
            Container.get(PatientFormatter),
            Container.get(VoiceHistoryPresenter),
            Container.get(VoiceTabPresenter),
        ),
);
