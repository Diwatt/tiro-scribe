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
import { EarlierEncounterFormatter } from '@/ViewModel/Voice/History/EarlierEncounterFormatter';
import { EarlierValueComparator } from '@/ViewModel/Voice/History/EarlierValueComparator';
import type { MeasureComparison } from '@/ViewModel/Voice/History/Value/MeasureComparison';
import { BuildingVoiceView } from './Value/BuildingVoiceView';
import { ChangeExplanationView } from './Value/ChangeExplanationView';
import { ComparedVoiceView } from './Value/ComparedVoiceView';
import { EarlierComparisonView } from './Value/EarlierComparisonView';
import { EarlierDifferenceView } from './Value/EarlierDifferenceView';
import { HabitBasis } from './Value/HabitBasis';
import { HabitReference } from './Value/HabitReference';
import { HabitShift } from './Value/HabitShift';
import { MomentTimelineView } from './Value/MomentTimelineView';
import { NotComparableVoiceView } from './Value/NotComparableVoiceView';
import { ProcessingVoiceView } from './Value/ProcessingVoiceView';
import { RecentMarksView } from './Value/RecentMarksView';
import { ShiftHeadingView } from './Value/ShiftHeadingView';
import { UnavailableVoiceView } from './Value/UnavailableVoiceView';
import { VoiceAspect } from './Value/VoiceAspect';
import { VoiceChange } from './Value/VoiceChange';
import { VoiceChangeView } from './Value/VoiceChangeView';
import type { VoiceComparisonView } from './Value/VoiceComparisonView';
import { VoiceFigureView } from './Value/VoiceFigureView';
import { VoiceGapLevel } from './Value/VoiceGapLevel';
import { VoiceGapView } from './Value/VoiceGapView';
import { VoiceHeadline } from './Value/VoiceHeadline';
import { VoiceIssueView } from './Value/VoiceIssueView';
import { VoiceMeasureValue } from './Value/VoiceMeasureValue';
import { VoiceUsualAspectView } from './Value/VoiceUsualAspectView';
import { VoiceFormatter } from './VoiceFormatter';
import { VoiceTechnicalFormatter } from './VoiceTechnicalFormatter';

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
        private readonly earlierValueComparator: EarlierValueComparator,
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
        const values = this.getValues(report.measures, report.session.talkTimePercent, Ll, locale);
        if (report.comparabilityIssues.length > 0) {
            const issues = this.getIssueViews(report.comparabilityIssues, Ll);

            return new NotComparableVoiceView(
                issues,
                this.getExplanation(issues, Ll),
                values,
                report.session.voiceRegistries,
            );
        }
        if (!report.status.hasHabit()) {
            return this.getBuildingView(report, history, values, Ll, locale);
        }
        const changes = report.measures
            .map((measure) => this.buildChange(measure))
            .filter((change): change is VoiceChange => change !== null)
            .sort((left, right) => right.shift.gapRatio - left.shift.gapRatio);

        return new ComparedVoiceView(
            changes.map((change) => this.getChangeView(change, report, Ll, locale)),
            this.getUsualAspectViews(report.measures, changes, Ll),
            VoiceFormatter.getHeadline(Ll, changes),
            new HabitBasis(report.status.nbComparableEncounters, report.status.spokenMinutes, report.nbExcludedTurns),
            values,
            report.session.voiceRegistries,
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
            new HabitReference(habit.median, habit.low, habit.high),
            new HabitShift(measure.value, direction, measure.getRobustZScore(), gapRatio, this.getLevel(gapRatio)),
            measure.trend?.nbEncounters ?? 1,
            measure.recent,
        );
    }

    private getBuildingView(
        report: EncounterProsodyComparison,
        history: VoiceHistory | null,
        values: readonly VoiceMeasureValue[],
        Ll: TranslationFunctions,
        locale: string,
    ): BuildingVoiceView {
        const total = HabitStatus.REQUIRED_ENCOUNTERS;
        const progress = this.earlierEncounterFormatter.getHabitProgress(report.status);
        const setAside = history === null ? null : this.earlierEncounterFormatter.getSetAsideSentence(history);
        const comparisons = history === null ? [] : this.earlierValueComparator.compareAll(history);
        if (comparisons.length === 0) {
            return new BuildingVoiceView(
                progress,
                null,
                new VoiceHeadline(Ll.voiceTab.buildingTitle(), Ll.voiceTab.buildingFirstBody({ total }), false),
                new EarlierComparisonView([], []),
                values,
                setAside,
                report.session.voiceRegistries,
            );
        }
        const differences = this.earlierValueComparator.getDifferences(comparisons);
        const alikeAspects = this.getAlikeAspectViews(comparisons, differences, Ll);
        const footnotes = [
            differences.length > 0 ? Ll.voiceTab.footnoteEarlierFigures() : null,
            Ll.voiceTab.footnoteEarlierLevels({ total }),
            setAside,
        ];

        return new BuildingVoiceView(
            progress,
            Ll.voiceTab.earlierContext({ count: report.status.nbComparableEncounters }),
            VoiceFormatter.getEarlierHeadline(Ll, differences, alikeAspects.length > 0),
            new EarlierComparisonView(
                differences.map((difference) => this.getDifferenceView(difference, Ll, locale)),
                alikeAspects,
            ),
            values,
            footnotes.filter((footnote) => footnote !== null).join(' '),
            report.session.voiceRegistries,
        );
    }

    private getAlikeAspectViews(
        comparisons: readonly MeasureComparison[],
        differences: readonly MeasureComparison[],
        Ll: TranslationFunctions,
    ): readonly VoiceUsualAspectView[] {
        return this.getQuietAspectViews(
            comparisons.map((comparison) => comparison.kind),
            new Set(differences.map((difference) => VoiceTabPresenter.getAspect(difference.kind))),
            Ll,
        );
    }

    private getDifferenceView(
        difference: MeasureComparison,
        Ll: TranslationFunctions,
        locale: string,
    ): EarlierDifferenceView {
        return new EarlierDifferenceView(
            difference.kind,
            VoiceFormatter.getTitle(Ll, difference.kind, difference.direction ?? ShiftDirection.Up),
            new VoiceFigureView(
                VoiceFormatter.formatValue(difference.kind, difference.usualValue, locale),
                VoiceFormatter.formatValue(difference.kind, difference.value, locale),
                VoiceFormatter.getUnit(Ll, difference.kind),
            ),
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
        const usual = VoiceFormatter.formatValue(change.kind, change.habit.usualValue, locale);
        const value = VoiceFormatter.formatValue(change.kind, change.shift.value, locale);

        return new VoiceChangeView(
            new ShiftHeadingView(
                change.kind,
                VoiceFormatter.getTitle(Ll, change.kind, change.shift.direction),
                VoiceFormatter.getSince(Ll, change.nbEncounters),
            ),
            new VoiceFigureView(usual, value, unit),
            new VoiceGapView(change.shift.level, VoiceFormatter.getLevelName(Ll, change.shift.level)),
            new RecentMarksView(
                change.recent,
                VoiceFormatter.getRecentSince(Ll, change.nbEncounters),
                Ll.voiceTab.recentLabel({ count: change.getNbRecentOut(), total: change.recent.length }),
            ),
            new ChangeExplanationView(
                VoiceFormatter.getDefinition(Ll, change.kind),
                Ll.voiceTab.detailToday({ value, usual, unit }),
                VoiceTechnicalFormatter.getRows(Ll, locale, change, report),
                this.getMoments(change.kind, Ll),
            ),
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

    // TODO(data) - "when in the encounter" shows sample positions: the start time
    // of every counted long pause is missing, the prosody pass keeps the rate
    // only (DESIGN.md 3.3, frame F3). To plug: read the moments from the
    // encounter's prosody report, compute the sentence from them, open the
    // transcript on the first one, then drop SampleContent here and the sample
    // tag in VoiceMomentPanel. Development builds only: null in a delivered app.
    private getMoments(kind: ProsodyMeasureKind, Ll: TranslationFunctions): MomentTimelineView | null {
        if (kind !== ProsodyMeasureKind.LongPauses || !this.sampleContent.isShown()) {
            return null;
        }

        return new MomentTimelineView(
            [0.09, 0.28, 0.52, 0.58, 0.66, 0.72, 0.8, 0.89, 0.94],
            Ll.voiceTab.momentsSample(),
        );
    }

    /** The measured aspects that do not stand out, each with its first measure. */
    private getQuietAspectViews(
        kinds: readonly ProsodyMeasureKind[],
        loudAspects: ReadonlySet<VoiceAspect | null>,
        Ll: TranslationFunctions,
    ): readonly VoiceUsualAspectView[] {
        return VoiceTabPresenter.ASPECT_ORDER.filter((aspect) => !loudAspects.has(aspect)).flatMap((aspect) => {
            const kind = kinds.find((candidate) => VoiceTabPresenter.getAspect(candidate) === aspect);

            return kind === undefined
                ? []
                : [new VoiceUsualAspectView(aspect, VoiceFormatter.getAspectName(Ll, aspect), kind)];
        });
    }

    private getUsualAspectViews(
        measures: readonly ProsodyMeasure[],
        changes: readonly VoiceChange[],
        Ll: TranslationFunctions,
    ): readonly VoiceUsualAspectView[] {
        return this.getQuietAspectViews(
            measures.map((measure) => measure.kind),
            new Set(changes.map((change) => change.aspect)),
            Ll,
        );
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
            Container.get(EarlierValueComparator),
            Container.get(SampleContent),
        ),
);
