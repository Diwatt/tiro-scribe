import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { EncounterProcessingStatusKind } from '@/Pipeline';
import { ProgressLineFormatter } from '@/ViewModel/Encounter/Sheet/ProgressLineFormatter';
import { SummaryFormatter } from '@/ViewModel/Encounter/Sheet/SummaryFormatter';
import { TranscriptFormatter } from '@/ViewModel/Encounter/Sheet/TranscriptFormatter';
import type { CurrentAnalysis } from '@/ViewModel/Encounter/Sheet/Value/CurrentAnalysis';
import type { LoadedEncounter } from '@/ViewModel/Encounter/Sheet/Value/LoadedEncounter';
import { SpeakerTalkTimeline } from '@/ViewModel/Encounter/Sheet/Value/SpeakerTalkTimeline';
import { VoiceVerdict } from '@/ViewModel/Encounter/Sheet/Value/VoiceVerdict';
import { VoiceComparisonVerdict } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceComparisonVerdict';
import type { VoiceComparisonView } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceComparisonView';
import { VoiceTabPresenter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceTabPresenter';
import type { VoiceHistoryView } from '@/ViewModel/Voice/History/Value/VoiceHistoryView';
import { VoiceHistoryPresenter } from '@/ViewModel/Voice/History/VoiceHistoryPresenter';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { EncounterSheetView } from './Value/EncounterSheetView';
import { FormatterCollection } from './Value/FormatterCollection';
import { HeadingView } from './Value/HeadingView';
import { PatientChipView } from './Value/PatientChipView';
import { SummaryTabView } from './Value/SummaryTabView';
import { TranscriptTabView } from './Value/TranscriptTabView';
import { VoiceTabView } from './Value/VoiceTabView';

/** EncounterSheetPresenter - assembles the whole encounter sheet view, section
 * by section, in one pure place. */
export class EncounterSheetPresenter {
    public constructor(
        private readonly localization: Localization,
        private readonly formatters: FormatterCollection,
        private readonly voiceHistoryPresenter: VoiceHistoryPresenter,
        private readonly voiceTabPresenter: VoiceTabPresenter,
    ) {}

    public getFailureMessage(): string {
        return this.localization.getLL().encounterScreen.loadFailed();
    }

    public getView(loaded: LoadedEncounter, currentAnalysis: CurrentAnalysis, focusStartMs: number): EncounterSheetView {
        const encounter = loaded.encounter;
        const patient = loaded.attributedPatient.patient;
        const patientName = this.formatters.patient.getPatientName(patient);
        const lines = this.formatters.transcript.getLines(loaded.speechTurns, patientName);
        const voice = this.getVoiceView(loaded, currentAnalysis);
        const summary = this.formatters.summary.getSummaryView(loaded.summary, currentAnalysis);
        const nbVoiceChanges =
            voice.comparison.verdict === VoiceComparisonVerdict.Compared ? voice.comparison.changes.length : 0;
        const notReadyLabel = this.localization.getLL().encounterScreen.tabNotReady();
        const patientActionLabel =
            patient === null ? null : this.localization.getLL().encounterScreen.openPatientLabel();

        return new EncounterSheetView(
            new HeadingView(
                new PatientChipView(
                    patientName,
                    patient === null ? patientName : patient.patientId,
                    this.formatters.patient.getInitial(patientName),
                    patientActionLabel,
                ),
                this.formatters.heading.getTitle(encounter.getCreatedAt()),
                this.formatters.heading.getDuration(encounter.getTotalDuration()),
                loaded.attributedPatient.rank === null
                    ? null
                    : this.formatters.heading.getRank(loaded.attributedPatient.rank),
                this.formatters.heading.getDeviceTag(currentAnalysis),
                this.formatters.heading.getRecoveryNotice(encounter.getRecoveryStatus()),
            ),
            this.formatters.progress.getProgressLine(currentAnalysis),
            this.getVoiceChangesBanner(nbVoiceChanges),
            currentAnalysis.isReadable,
            new TranscriptTabView(
                lines,
                SpeakerTalkTimeline.of(loaded.speechTurns, encounter.getTotalDuration()),
                this.formatters.transcript.getTimingNote(lines),
                this.formatters.transcript.getFocusLineId(lines, focusStartMs),
            ),
            new VoiceTabView(
                voice.comparison,
                voice.history,
                patient !== null,
                nbVoiceChanges > 0 ? String(nbVoiceChanges) : null,
                currentAnalysis.isVoiceMeasured ? null : notReadyLabel,
            ),
            new SummaryTabView(summary, summary.isReady() ? null : notReadyLabel),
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
        currentAnalysis: CurrentAnalysis,
    ): { comparison: VoiceComparisonView; history: VoiceHistoryView | null } {
        const voice = loaded.voice;
        if (voice.verdict === VoiceVerdict.Measured) {
            return {
                comparison: this.voiceTabPresenter.getView(voice.prosody, voice.history),
                history: this.voiceHistoryPresenter.getView(loaded.attributedPatient.patient, voice.history),
            };
        }
        const isProcessing =
            !currentAnalysis.isVoiceMeasured && loaded.queue.status !== EncounterProcessingStatusKind.Transcribed;

        return { comparison: this.voiceTabPresenter.getView(null, null, isProcessing), history: null };
    }
}

Container.register(
    EncounterSheetPresenter,
    () =>
        new EncounterSheetPresenter(
            Container.get(Localization),
            new FormatterCollection(
                Container.get(EncounterHeadingFormatter),
                Container.get(TranscriptFormatter),
                Container.get(ProgressLineFormatter),
                Container.get(SummaryFormatter),
                Container.get(PatientFormatter),
            ),
            Container.get(VoiceHistoryPresenter),
            Container.get(VoiceTabPresenter),
        ),
);
