import { Container } from '@/Core/Container';
import {
    type EncounterProsodyComparison,
    HabitStatus,
    type ProsodyMeasure,
    ProsodyMeasureKind,
    ShiftDirection,
} from '@/Pipeline';
import { BuildingVoiceView } from './Value/BuildingVoiceView';
import { ComparedVoiceView } from './Value/ComparedVoiceView';
import { NotComparableVoiceView } from './Value/NotComparableVoiceView';
import { ProcessingVoiceView } from './Value/ProcessingVoiceView';
import { UnavailableVoiceView } from './Value/UnavailableVoiceView';
import { VoiceAspect } from './Value/VoiceAspect';
import { VoiceChange } from './Value/VoiceChange';
import { VoiceGapLevel } from './Value/VoiceGapLevel';
import { VoiceMeasureValue } from './Value/VoiceMeasureValue';
import type { VoiceComparisonView } from './Value/VoiceComparisonView';
import { VoiceSessionCurves } from './Value/VoiceSessionCurves';

/**
 * VoiceTabPresenter - turns the encounter's prosody report into what the
 * Voice tab reads: a verdict, then the changes ranked by gap and the aspects
 * that stay usual. The gap level compares the distance to the habit median
 * with the band half-width (1 = on the band edge).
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

    public static getAspect(kind: ProsodyMeasureKind): VoiceAspect | null {
        return VoiceTabPresenter.ASPECTS[kind] ?? null;
    }

    public build(report: EncounterProsodyComparison | null, isProcessing = false): VoiceComparisonView {
        if (report === null || report.measures.length === 0) {
            return isProcessing ? new ProcessingVoiceView() : new UnavailableVoiceView();
        }
        const values = this.getValues(report.measures, report.talkTimePercent);
        const curves = new VoiceSessionCurves(
            report.pitch,
            report.articulation,
            report.intensity,
            report.durationMinutes,
        );
        if (report.comparabilityIssues.length > 0) {
            return new NotComparableVoiceView(report.comparabilityIssues, values, curves, report.voiceRegistries);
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
        const measuredAspects = new Set(
            report.measures
                .map((measure) => VoiceTabPresenter.getAspect(measure.kind))
                .filter((aspect): aspect is VoiceAspect => aspect !== null),
        );
        const changedAspects = new Set(changes.map((change) => change.aspect));
        const usualAspects = VoiceTabPresenter.ASPECT_ORDER.filter(
            (aspect) => measuredAspects.has(aspect) && !changedAspects.has(aspect),
        );

        return new ComparedVoiceView(
            changes,
            usualAspects,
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


    /** The monitored measures grouped by aspect in reading order, then the talk-time context last. */
    private getValues(measures: readonly ProsodyMeasure[], talkTimePercent: number | null): VoiceMeasureValue[] {
        const values: VoiceMeasureValue[] = [];
        for (const measure of measures) {
            const aspect = VoiceTabPresenter.getAspect(measure.kind);
            if (aspect !== null) {
                values.push(new VoiceMeasureValue(measure.kind, aspect, measure.value));
            } else if (measure.kind === ProsodyMeasureKind.TalkTime) {
                values.push(new VoiceMeasureValue(measure.kind, null, measure.value));
            }
        }

        if (talkTimePercent !== null && !values.some((value) => value.kind === ProsodyMeasureKind.TalkTime)) {
            values.push(new VoiceMeasureValue(ProsodyMeasureKind.TalkTime, null, talkTimePercent));
        }
        return values.sort(
            (left, right) => VoiceTabPresenter.getAspectRank(left) - VoiceTabPresenter.getAspectRank(right),
        );
    }
}

Container.register(VoiceTabPresenter, () => new VoiceTabPresenter());
