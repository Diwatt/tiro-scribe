import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import {
    Encounter,
    EncounterSummary,
    NamedPatient,
    NumberedPatient,
    RecoveryStatus,
    SpeakerAttribution,
    SpeechTurn,
    type EncounterPatient,
} from '@/Entity';
import { Localization } from '@/Localization';
import {
    EncounterContext,
    EncounterProsodyComparison,
    HabitRange,
    HabitStatus,
    ProsodyMeasure,
    ProsodyMeasureKind,
    ProsodyTrack,
    ProsodyTrackSet,
    RecordingContext,
    VoiceHistory,
} from '@/Pipeline';
import { EncounterJobStatus, EncounterSummaryJobState } from '@/ViewModel/Encounter/Sheet/Value/EncounterJobStatus';
import { CurrentAnalysis } from '@/ViewModel/Encounter/Sheet/Value/CurrentAnalysis';
import { RankedPatient } from '@/ViewModel/Encounter/Sheet/Value/RankedPatient';
import { CurrentPass } from '@/ViewModel/Encounter/Sheet/Value/CurrentPass';
import { LoadedEncounter } from '@/ViewModel/Encounter/Sheet/Value/LoadedEncounter';
import { MeasuredVoice } from '@/ViewModel/Encounter/Sheet/Value/MeasuredVoice';
import { MissingSummary } from '@/ViewModel/Encounter/Sheet/Value/MissingSummary';
import { UnmeasuredVoice } from '@/ViewModel/Encounter/Sheet/Value/UnmeasuredVoice';
import { WrittenSummary } from '@/ViewModel/Encounter/Sheet/Value/WrittenSummary';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { ProgressLineKind } from '@/ViewModel/Encounter/Sheet/Value/ProgressLine';
import { ProgressLineFormatter } from '@/ViewModel/Encounter/Sheet/ProgressLineFormatter';
import { EncounterSheetPresenter } from '@/ViewModel/Encounter/Sheet/EncounterSheetPresenter';
import { FormatterCollection } from '@/ViewModel/Encounter/Sheet/Value/FormatterCollection';
import { EncounterSummaryKind } from '@/ViewModel/Encounter/Sheet/Value/SummaryContentView';
import { SummaryFormatter } from '@/ViewModel/Encounter/Sheet/SummaryFormatter';
import { TranscriptFormatter } from '@/ViewModel/Encounter/Sheet/TranscriptFormatter';
import { TurnTimingResolver } from '@/ViewModel/Encounter/Sheet/TurnTimingResolver';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { EarlierEncounterFormatter } from '@/ViewModel/Voice/History/EarlierEncounterFormatter';
import { EarlierValueComparator } from '@/ViewModel/Voice/History/EarlierValueComparator';
import { VoiceHistoryPresenter } from '@/ViewModel/Voice/History/VoiceHistoryPresenter';
import { VoiceTabPresenter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceTabPresenter';
import { ChangeRanker } from '@/ViewModel/Encounter/Sheet/Voice/ChangeRanker';
import { VoiceComparisonVerdict } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceComparisonVerdict';

dayjs.extend(utc);

const localization = new Localization();
const Ll = localization.getLL();
const headingFormatter = new EncounterHeadingFormatter(localization);
const patientFormatter = new PatientFormatter(localization, headingFormatter);
const presenter = new EncounterSheetPresenter(
    localization,
    new FormatterCollection(
        headingFormatter,
        new TranscriptFormatter(localization, new TurnTimingResolver()),
        new ProgressLineFormatter(localization),
        new SummaryFormatter(localization),
        patientFormatter,
    ),
    new VoiceHistoryPresenter(
    localization,
    patientFormatter,
    new EarlierEncounterFormatter(localization),
    new EarlierValueComparator(),
),
    new VoiceTabPresenter(
        localization,
        new EarlierEncounterFormatter(localization),
        new EarlierValueComparator(),
        new ChangeRanker(),
    ),
);

const ENCOUNTER = new Encounter({
    therapistId: 'therapist-1',
    uuid: 'enc-1',
    createdAt: dayjs.utc('2026-11-04T10:30:00Z'),
    totalDuration: 3_120_000,
});
const EMPTY_TRACK = new ProsodyTrack([], 0, 0);
const PITCH_HABIT = new HabitRange(150, 190, 170, 5);
const PAUSES_HABIT = new HabitRange(0, 1, 0.5, 2);
const HISTORY = new VoiceHistory(new Map(), new HabitStatus(5, 30, true), 'enc-1');

const turnOf = (id: string, startMs: number, speakerLabel: string): SpeechTurn =>
    new SpeechTurn(id, startMs, startMs + 1_000, 'Words.', 0.9, new SpeakerAttribution(speakerLabel));

const currentAnalysisOf = (options: {
    isReadable?: boolean;
    isVoiceMeasured?: boolean;
    isSummaryWritten?: boolean;
    isAudioDestroyed?: boolean;
    needsVoiceConfirmation?: boolean;
    hasSpeech?: boolean;
    summaryJob?: EncounterSummaryJobState;
    waitReason?: null;
    isCharging?: boolean;
} = {}): CurrentAnalysis =>
    new CurrentAnalysis(
        options.isReadable ?? false,
        options.isVoiceMeasured ?? false,
        options.isSummaryWritten ?? false,
        options.isAudioDestroyed ?? false,
        options.needsVoiceConfirmation ?? false,
        options.hasSpeech ?? false,
        new CurrentPass(options.summaryJob ?? EncounterSummaryJobState.Missing, options.waitReason ?? null, options.isCharging ?? false, null),
    );

const loadedOf = (options: {
    turns?: readonly SpeechTurn[];
    patient?: EncounterPatient | null;
    encounterRank?: number | null;
    summary?: LoadedEncounter['summary'];
    voice?: LoadedEncounter['voice'];
    queueItems?: Parameters<typeof EncounterJobStatus.fromQueueItems>[0];
} = {}): LoadedEncounter =>
    new LoadedEncounter(
        ENCOUNTER,
        options.turns ?? [],
        new RankedPatient(options.patient ?? null, options.encounterRank ?? null),
        options.summary ?? new MissingSummary(),
        options.voice ?? new UnmeasuredVoice(),
        EncounterJobStatus.fromQueueItems(options.queueItems ?? [], false),
        false,
    );

const reportOf = (measures: readonly ProsodyMeasure[], status = new HabitStatus(5, 30, true)) =>
    new EncounterProsodyComparison(
        status,
        measures,
        new ProsodyTrackSet(EMPTY_TRACK, EMPTY_TRACK, EMPTY_TRACK),
        new RecordingContext(null, '', ''),
        0,
        new EncounterContext(52 * 60_000, null, null),
        [],
    );

describe('EncounterSheetPresenter', () => {
    it('renders the empty encounter with the generic subject and no voice yet', () => {
        const currentAnalysis = currentAnalysisOf();
        const view = presenter.getView(loadedOf(), currentAnalysis, Number.NaN);

        expect(view.heading.patient.patientName).toBe(Ll.encounterScreen.defaultPatientName());
        expect(view.heading.patient.patientKey).toBe(view.heading.patient.patientName);
        expect(view.heading.patient.patientInitial).toBe(patientFormatter.getInitial(view.heading.patient.patientName));
        expect(view.heading.patient.patientActionLabel).toBeNull();
        expect(view.heading.title).toBe(headingFormatter.getTitle(ENCOUNTER.getCreatedAt()));
        expect(view.heading.duration).toBe(headingFormatter.getDuration(ENCOUNTER.getTotalDuration()));
        expect(view.heading.rank).toBeNull();
        expect(view.transcriptTab.lines).toHaveLength(0);
        expect(view.transcriptTab.timingNote).toBeNull();
        expect(view.voiceTab.comparison.verdict).toBe(VoiceComparisonVerdict.Processing);
        expect(view.voiceTab.history).toBeNull();
        expect(view.summaryTab.summary.kind).toBe(EncounterSummaryKind.NothingToSummarize);
        expect(view.heading.deviceTag).toBe(headingFormatter.getDeviceTag(currentAnalysis));
        expect(view.progressLine?.kind).toBe(ProgressLineKind.Running);
        expect(view.heading.recoveryNotice).toBeNull();
        expect(view.voiceChangesBanner).toBeNull();
        expect(view.voiceTab.badge).toBeNull();
        expect(view.voiceTab.notReady).toBe(Ll.encounterScreen.tabNotReady());
        expect(view.summaryTab.notReady).toBeNull();
        expect(view.transcriptTab.focusLineId).toBeNull();
        expect(view.voiceTab.canOpenVoiceHistory).toBe(false);
        expect(view.canExport).toBe(false);
    });

    it('names a named subject, ranks it and opens its protections', () => {
        const summary = new WrittenSummary(
            new EncounterSummary({ encounterId: 'enc-1', text: 'Better.\n\nCalmer.', blocks: [], isComplete: true }),
        );
        const currentAnalysis = currentAnalysisOf({
            isReadable: true,
            isVoiceMeasured: true,
            isSummaryWritten: true,
            isAudioDestroyed: true,
            hasSpeech: true,
        });
        const view = presenter.getView(
            loadedOf({
                turns: [turnOf('turn-0', 0, 'patient')],
                patient: new NamedPatient('patient-a', 'The Wolf Man'),
                encounterRank: 2,
                summary,
                voice: new MeasuredVoice(reportOf([]), HISTORY),
            }),
            currentAnalysis,
            Number.NaN,
        );

        expect(view.heading.patient.patientName).toBe('The Wolf Man');
        expect(view.heading.patient.patientKey).toBe('patient-a');
        expect(view.heading.patient.patientActionLabel).toBe(Ll.encounterScreen.openPatientLabel());
        expect(view.heading.rank).toBe(headingFormatter.getRank(2));
        expect(view.transcriptTab.lines).toHaveLength(1);
        expect(view.voiceTab.comparison.verdict).toBe(VoiceComparisonVerdict.Unavailable);
        expect(view.voiceTab.history).not.toBeNull();
        expect(view.summaryTab.summary.kind).toBe(EncounterSummaryKind.Ready);
        expect(view.voiceTab.notReady).toBeNull();
        expect(view.summaryTab.notReady).toBeNull();
        expect(view.voiceTab.canOpenVoiceHistory).toBe(true);
        expect(view.canExport).toBe(true);
    });

    it('names a numbered subject by its creation pseudonym', () => {
        const view = presenter.getView(
            loadedOf({ patient: new NumberedPatient('patient-b', 3) }),
            currentAnalysisOf(),
            Number.NaN,
        );

        expect(view.heading.patient.patientName).toBe(patientFormatter.getPseudonym(3));
        expect(view.heading.patient.patientKey).toBe('patient-b');
    });

    it('carries one compared change, its banner and its badge', () => {
        const voice = new MeasuredVoice(
            reportOf([new ProsodyMeasure(ProsodyMeasureKind.MedianPitch, 200, PITCH_HABIT, [])]),
            HISTORY,
        );
        const view = presenter.getView(
            loadedOf({ voice }),
            currentAnalysisOf({ isVoiceMeasured: true }),
            Number.NaN,
        );

        expect(view.voiceTab.comparison.verdict).toBe(VoiceComparisonVerdict.Compared);
        expect(view.voiceChangesBanner).toBe(Ll.voiceTab.bannerOne());
        expect(view.voiceTab.badge).toBe('1');
    });

    it('carries the many-changes banner and counts each change', () => {
        const voice = new MeasuredVoice(
            reportOf([
                new ProsodyMeasure(ProsodyMeasureKind.MedianPitch, 200, PITCH_HABIT, []),
                new ProsodyMeasure(ProsodyMeasureKind.LongPauses, 5, PAUSES_HABIT, []),
            ]),
            HISTORY,
        );
        const view = presenter.getView(
            loadedOf({ voice }),
            currentAnalysisOf({ isVoiceMeasured: true }),
            Number.NaN,
        );

        expect(view.voiceChangesBanner).toBe(Ll.voiceTab.bannerMany({ count: 2 }));
        expect(view.voiceTab.badge).toBe('2');
    });

    it('reads a building voice while the habit is still armed', () => {
        const voice = new MeasuredVoice(
            reportOf([new ProsodyMeasure(ProsodyMeasureKind.MedianPitch, 186, PITCH_HABIT, [])], new HabitStatus(2, 30, true)),
            HISTORY,
        );
        const view = presenter.getView(
            loadedOf({ voice }),
            currentAnalysisOf({ isVoiceMeasured: false }),
            Number.NaN,
        );

        expect(view.voiceTab.comparison.verdict).toBe(VoiceComparisonVerdict.Building);
        expect(view.voiceChangesBanner).toBeNull();
        expect(view.voiceTab.badge).toBeNull();
    });

    it('focuses the last line starting at or before the passage time', () => {
        const view = presenter.getView(
            loadedOf({ turns: [turnOf('turn-0', 0, 'patient'), turnOf('turn-1', 10_000, 'therapist')] }),
            currentAnalysisOf(),
            10_000,
        );

        expect(view.transcriptTab.lines).toHaveLength(2);
        expect(view.transcriptTab.focusLineId).toBe('turn-1');
    });

    it('reports the neutral notice of an interrupted capture', () => {
        const interrupted = new Encounter({
            therapistId: 'therapist-1',
            uuid: 'enc-2',
            createdAt: dayjs.utc('2026-11-04T10:30:00Z'),
            totalDuration: 3_120_000,
        });
        interrupted.setRecoveryStatus(RecoveryStatus.Interrupted);
        const loaded = new LoadedEncounter(
            interrupted,
            [],
            new RankedPatient(null, null),
            new MissingSummary(),
            new UnmeasuredVoice(),
            EncounterJobStatus.fromQueueItems([], false),
            false,
        );
        const view = presenter.getView(loaded, currentAnalysisOf(), Number.NaN);

        expect(view.heading.recoveryNotice).toBe(Ll.encounterScreen.recoveredRecordingNotice());
    });

    it('reads the confirm-voice progress line when the voice waits for the therapist', () => {
        const view = presenter.getView(loadedOf(), currentAnalysisOf({ needsVoiceConfirmation: true }), Number.NaN);

        expect(view.progressLine?.kind).toBe(ProgressLineKind.ConfirmVoice);
    });

    it('returns the translated failure message', () => {
        expect(presenter.getFailureMessage()).toBe(Ll.encounterScreen.loadFailed());
    });
});
