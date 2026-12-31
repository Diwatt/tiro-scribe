import { Container } from '@/Core/Container';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import {
    type EncounterComparabilityIssue,
    type EncounterProsodyComparison,
    HabitStatus,
    type ProsodyMeasure,
    ProsodyMeasureKind,
    type ProsodyTrack,
    ShiftDirection,
} from '@/Pipeline';
import { BuildingVoiceView } from './Value/BuildingVoiceView';
import { ComparedVoiceView } from './Value/ComparedVoiceView';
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
import { VoiceCurveSet } from './Value/VoiceCurveSet';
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

    public constructor(private readonly localization: Localization) {}

    public static getAspect(kind: ProsodyMeasureKind): VoiceAspect | null {
        return VoiceTabPresenter.ASPECTS[kind] ?? null;
    }

    public getView(report: EncounterProsodyComparison | null, isProcessing = false): VoiceComparisonView {
        if (report === null || report.measures.length === 0) {
            return isProcessing ? new ProcessingVoiceView() : new UnavailableVoiceView();
        }
        const Ll = this.localization.getLL();
        const locale = this.localization.getLocale();
        const values = this.getValues(report.measures, report.talkTimePercent, Ll, locale);
        const curves = this.getCurves(report, Ll, locale);
        if (report.comparabilityIssues.length > 0) {
            return new NotComparableVoiceView(
                this.getIssueViews(report.comparabilityIssues, Ll),
                values,
                curves,
                report.voiceRegistries,
            );
        }
        if (!report.status.hasHabit()) {
            return new BuildingVoiceView(
                report.status.nbComparableEncounters,
                HabitStatus.REQUIRED_ENCOUNTERS,
                values,
                curves,
                report.voiceRegistries,
            );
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
            curves,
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
        );
    }

    private getCurveMedian(
        track: ProsodyTrack,
        kind: ProsodyMeasureKind,
        Ll: TranslationFunctions,
        locale: string,
    ): string {
        return Ll.voiceTab.curveMedian({
            value: VoiceFormatter.formatValue(kind, track.getMedian(), locale),
            unit: VoiceFormatter.getUnit(Ll, kind),
        });
    }

    private getCurves(
        report: EncounterProsodyComparison,
        Ll: TranslationFunctions,
        locale: string,
    ): VoiceCurveSet {
        return new VoiceCurveSet(
            report.pitch,
            report.articulation,
            report.intensity,
            report.durationMinutes,
            this.getCurveMedian(report.pitch, ProsodyMeasureKind.MedianPitch, Ll, locale),
            this.getCurveMedian(report.articulation, ProsodyMeasureKind.ArticulationRate, Ll, locale),
        );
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

Container.register(VoiceTabPresenter, () => new VoiceTabPresenter(Container.get(Localization)));
