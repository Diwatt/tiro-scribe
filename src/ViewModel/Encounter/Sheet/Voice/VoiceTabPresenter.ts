import { Container } from '@/Core/Container';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import {
    type EncounterComparabilityIssue,
    type EncounterProsodyComparison,
    HabitStatus,
    type ProsodyMeasure,
    ProsodyMeasureKind,
    ShiftDirection,
    type VoiceHistory,
} from '@/Pipeline';
import { SampleContent } from '@/ViewModel/Preview/SampleContent';
import { EarlierEncounterFormatter } from './EarlierEncounterFormatter';
import { BuildingVoiceView } from './Value/BuildingVoiceView';
import { ComparedVoiceView } from './Value/ComparedVoiceView';
import { MomentTimelineView } from './Value/MomentTimelineView';
import { NotComparableVoiceView } from './Value/NotComparableVoiceView';
import { ProcessingVoiceView } from './Value/ProcessingVoiceView';
import { UnavailableVoiceView } from './Value/UnavailableVoiceView';
import { VoiceAspect } from './Value/VoiceAspect';
import { VoiceChange } from './Value/VoiceChange';
import { VoiceChangeView } from './Value/VoiceChangeView';
import type { VoiceComparisonView } from './Value/VoiceComparisonView';
import { VoiceFigureView } from './Value/VoiceFigureView';
import { VoiceGapLevel } from './Value/VoiceGapLevel';
import { VoiceGapView } from './Value/VoiceGapView';
import { VoiceIssueView } from './Value/VoiceIssueView';
import { VoiceMeasureValue } from './Value/VoiceMeasureValue';
import { VoiceUsualAspectView } from './Value/VoiceUsualAspectView';
import { VoiceTechnicalFormatter } from './VoiceTechnicalFormatter';
import { VoiceFormatter } from './VoiceFormatter';

/**
 * VoiceTabPresenter - turns the encounter's prosody report into what the
 * Voice tab reads: a verdict, then the changes ranked by gap and the aspects
 * that stay usual, every word and figure ready to show. The gap level compares
 * the distance to the habit median with the band half-width (1 = on the band edge).
 */
export class VoiceTabPresenter {
    /** [TO BE CALIBRATED ON REAL HISTORIES] gap ratios where the reading turns clear, then strong. */
    public static readonly CLEAR_GAP_FROM = 1.5;
    public static readonly STRONG_GAP_FROM = 2;
    public static readonly ASPECT_ORDER: readonly VoiceAspect[] = [
        VoiceAspect.Pitch,
        VoiceAspect.Pace,
        VoiceAspect.Pauses,
        VoiceAspect.VoiceQuality,
    ];

    /** Only the habit-monitored measures read through an aspect; context measures carry none. */
    private static readonly ASPECTS: Readonly<Partial<Record<ProsodyMeasureKind, VoiceAspect>>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: VoiceAspect.VoiceQuality,
        [ProsodyMeasureKind.ArticulationRate]: VoiceAspect.Pace,
        [ProsodyMeasureKind.VoicePeriodicity]: VoiceAspect.VoiceQuality,
        [ProsodyMeasureKind.LongPauses]: VoiceAspect.Pauses,
        [ProsodyMeasureKind.MedianPitch]: VoiceAspect.Pitch,
        [ProsodyMeasureKind.PitchVariability]: VoiceAspect.Pitch,
    };

    public constructor(
        private readonly localization: Localization,
        private readonly earlierEncounterFormatter: EarlierEncounterFormatter,
        private readonly sampleContent: SampleContent,
    ) {}

    public static getAspect(kind: ProsodyMeasureKind): VoiceAspect | null {
        return VoiceTabPresenter.ASPECTS[kind] ?? null;
    }

    public getView(
        report: EncounterProsodyComparison | null,
        history: VoiceHistory | null = null,
        isProcessing = false,
    ): VoiceComparisonView {
        if (report === null || report.measures.length === 0) {
            return isProcessing ? new ProcessingVoiceView() : new UnavailableVoiceView();
        }
        const Ll = this.localization.getLL();
        const locale = this.localization.getLocale();
        const values = this.getValues(report.measures, report.talkTimePercent, Ll, locale);
        if (report.comparabilityIssues.length > 0) {
            const issues = this.getIssueViews(report.comparabilityIssues, Ll);

            return new NotComparableVoiceView(
                issues,
                this.getExplanation(issues, Ll),
                values,
                report.voiceRegistries,
            );
        }
        if (!report.status.hasHabit()) {
            return this.getBuildingView(report, history, values, Ll);
        }
        const changes = report.measures
            .map((measure) => this.buildChange(measure))
            .filter((change): change is VoiceChange => change !== null)
            .sort((left, right) => right.gapRatio - left.gapRatio);

        return new ComparedVoiceView(
            changes.map((change) => this.getChangeView(change, report, Ll, locale)),
            this.getUsualAspectViews(report.measures, changes, Ll),
            VoiceFormatter.getHeadline(Ll, changes),
            report.status.nbComparableEncounters,
            report.status.spokenMinutes,
            report.nbExcludedTurns,
            values,
            report.voiceRegistries,
        );
    }

    public getLevel(gapRatio: number): VoiceGapLevel {
        if (gapRatio >= VoiceTabPresenter.STRONG_GAP_FROM) {
            return VoiceGapLevel.Strong;
        }

        return gapRatio >= VoiceTabPresenter.CLEAR_GAP_FROM ? VoiceGapLevel.Clear : VoiceGapLevel.Slight;
    }

    private buildChange(measure: ProsodyMeasure): VoiceChange | null {
        const habit = measure.habit;
        const aspect = VoiceTabPresenter.getAspect(measure.kind);
        if (habit === null || aspect === null || !measure.isOutOfHabit()) {
            return null;
        }
        const direction = habit.getShiftDirection(measure.value) ?? ShiftDirection.Up;
        const halfWidth = direction === ShiftDirection.Up ? habit.high - habit.median : habit.median - habit.low;
        const gapRatio = halfWidth > 0 ? Math.abs(measure.value - habit.median) / halfWidth : 0;

        return new VoiceChange(
            measure.kind,
            aspect,
            direction,
            measure.value,
            habit.median,
            habit.low,
            habit.high,
            measure.getRobustZScore(),
            gapRatio,
            this.getLevel(gapRatio),
            measure.trend?.nbEncounters ?? 1,
            measure.recent,
        );
    }

    private getBuildingView(
        report: EncounterProsodyComparison,
        history: VoiceHistory | null,
        values: readonly VoiceMeasureValue[],
        Ll: TranslationFunctions,
    ): BuildingVoiceView {
        const status = report.status;
        const isFirst = status.nbComparableEncounters === 0;
        const total = HabitStatus.REQUIRED_ENCOUNTERS;
        const progress =
            status.nbComparableEncounters === 1
                ? Ll.voiceTab.buildingProgressOne({ total })
                : Ll.voiceTab.buildingProgress({ current: status.nbComparableEncounters, total });

        return new BuildingVoiceView(
            status.nbComparableEncounters,
            total,
            progress,
            isFirst
                ? Ll.voiceTab.buildingFirstBody({ total })
                : Ll.voiceTab.buildingBody({ progress, missing: status.getNbMissing() }),
            values,
            isFirst || history === null ? [] : this.earlierEncounterFormatter.getScales(history),
            this.earlierEncounterFormatter.getPreviousLabel(status),
            history === null ? null : this.earlierEncounterFormatter.getSetAside(history),
            report.voiceRegistries,
        );
    }

    private static getAspectRank(value: VoiceMeasureValue): number {
        if (value.aspect === null) {
            return VoiceTabPresenter.ASPECT_ORDER.length;
        }

        return VoiceTabPresenter.ASPECT_ORDER.indexOf(value.aspect);
    }

    private getChangeView(
        change: VoiceChange,
        report: EncounterProsodyComparison,
        Ll: TranslationFunctions,
        locale: string,
    ): VoiceChangeView {
        const unit = VoiceFormatter.getUnit(Ll, change.kind);
        const usual = VoiceFormatter.formatValue(change.kind, change.usualValue, locale);
        const value = VoiceFormatter.formatValue(change.kind, change.value, locale);

        return new VoiceChangeView(
            change.kind,
            VoiceFormatter.getTitle(Ll, change.kind, change.direction),
            VoiceFormatter.getSince(Ll, change.nbEncounters),
            new VoiceFigureView(usual, value, unit),
            new VoiceGapView(change.level, VoiceFormatter.getLevelName(Ll, change.level)),
            VoiceFormatter.getDefinition(Ll, change.kind),
            Ll.voiceTab.detailToday({ value, usual, unit }),
            change.recent,
            VoiceFormatter.getRecentSince(Ll, change.nbEncounters),
            Ll.voiceTab.recentLabel({ count: change.getNbRecentOut(), total: change.recent.length }),
            VoiceTechnicalFormatter.getRows(Ll, locale, change, report),
            this.getMoments(change.kind, Ll),
        );
    }

    /** The issues as one sentence, then why the encounter is not compared. */
    private getExplanation(issues: readonly VoiceIssueView[], Ll: TranslationFunctions): string {
        const reasons = issues.reduce(
            (sentence, issue) =>
                sentence === ''
                    ? issue.label
                    : Ll.voiceTab.issueJoined({ first: sentence, second: VoiceFormatter.lowerFirst(issue.label) }),
            '',
        );

        return `${reasons}. ${Ll.voiceTab.notComparableBody()}`;
    }

    private getIssueViews(
        issues: readonly EncounterComparabilityIssue[],
        Ll: TranslationFunctions,
    ): readonly VoiceIssueView[] {
        return issues.map((issue) => new VoiceIssueView(issue, VoiceFormatter.getIssue(Ll, issue)));
    }

    private getMeasureValue(
        kind: ProsodyMeasureKind,
        aspect: VoiceAspect | null,
        value: number,
        Ll: TranslationFunctions,
        locale: string,
    ): VoiceMeasureValue {
        return new VoiceMeasureValue(
            kind,
            aspect,
            value,
            VoiceFormatter.getMeasureName(Ll, kind),
            `${VoiceFormatter.formatValue(kind, value, locale)} ${VoiceFormatter.getUnit(Ll, kind)}`,
            VoiceFormatter.getMeasureNote(Ll, kind),
        );
    }

    /*
     * ======================================================================
     * TODO(data) - "WHEN IN THE ENCOUNTER" SHOWS SAMPLE POSITIONS
     * ----------------------------------------------------------------------
     * Missing: the start time of every counted long pause. The prosody pass
     * keeps the rate only, never the moments (DESIGN.md 3.3, frame F3).
     * To plug: read the moments from the encounter's prosody report, compute
     * the sentence from them, open the transcript on the first one, then
     * drop SampleContent here and the sample tag in VoiceMomentPanel.
     * Development builds only: null in a delivered app, the panel is absent.
     * ======================================================================
     */
    private getMoments(kind: ProsodyMeasureKind, Ll: TranslationFunctions): MomentTimelineView | null {
        if (kind !== ProsodyMeasureKind.LongPauses || !this.sampleContent.isShown()) {
            return null;
        }

        return new MomentTimelineView(
            [0.09, 0.28, 0.52, 0.58, 0.66, 0.72, 0.8, 0.89, 0.94],
            Ll.voiceTab.momentsSample(),
        );
    }

    private getUsualAspectViews(
        measures: readonly ProsodyMeasure[],
        changes: readonly VoiceChange[],
        Ll: TranslationFunctions,
    ): readonly VoiceUsualAspectView[] {
        const measuredAspects = new Set(
            measures
                .map((measure) => VoiceTabPresenter.getAspect(measure.kind))
                .filter((aspect): aspect is VoiceAspect => aspect !== null),
        );
        const changedAspects = new Set(changes.map((change) => change.aspect));

        return VoiceTabPresenter.ASPECT_ORDER.filter(
            (aspect) => measuredAspects.has(aspect) && !changedAspects.has(aspect),
        ).map((aspect) => new VoiceUsualAspectView(aspect, VoiceFormatter.getAspectName(Ll, aspect)));
    }

    /** The monitored measures grouped by aspect in reading order, then the talk-time context last. */
    private getValues(
        measures: readonly ProsodyMeasure[],
        talkTimePercent: number | null,
        Ll: TranslationFunctions,
        locale: string,
    ): VoiceMeasureValue[] {
        const values: VoiceMeasureValue[] = [];
        for (const measure of measures) {
            const aspect = VoiceTabPresenter.getAspect(measure.kind);
            if (aspect !== null) {
                values.push(this.getMeasureValue(measure.kind, aspect, measure.value, Ll, locale));
            } else if (measure.kind === ProsodyMeasureKind.TalkTime) {
                values.push(this.getMeasureValue(measure.kind, null, measure.value, Ll, locale));
            }
        }

        if (talkTimePercent !== null && !values.some((value) => value.kind === ProsodyMeasureKind.TalkTime)) {
            values.push(this.getMeasureValue(ProsodyMeasureKind.TalkTime, null, talkTimePercent, Ll, locale));
        }

        return values.sort(
            (left, right) => VoiceTabPresenter.getAspectRank(left) - VoiceTabPresenter.getAspectRank(right),
        );
    }
}

Container.register(
    VoiceTabPresenter,
    () =>
        new VoiceTabPresenter(
            Container.get(Localization),
            Container.get(EarlierEncounterFormatter),
            Container.get(SampleContent),
        ),
);
