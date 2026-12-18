import { RecentMark } from '@/Components/Kit';
import { Container } from '@/Core/Container';
import {
    type EncounterProsodyComparison,
    HabitStatus,
    PatientHabitHistoryLoader,
    type ProsodyMeasure,
    ProsodyMeasureKind,
    RecentMark as ProsodyRecentMark,
    ShiftDirection,
} from '@/Pipeline';
import { BuildingVoiceReading } from './BuildingVoiceReading';
import { ComparedVoiceReading } from './ComparedVoiceReading';
import { NotComparableVoiceReading } from './NotComparableVoiceReading';
import { ProcessingVoiceReading } from './ProcessingVoiceReading';
import { UnavailableVoiceReading } from './UnavailableVoiceReading';
import { VoiceAspect } from './VoiceAspect';
import { VoiceChange } from './VoiceChange';
import { VoiceComparabilityIssue } from './VoiceComparabilityIssue';
import { VoiceGapLevel } from './VoiceGapLevel';
import { VoiceMeasureValue } from './VoiceMeasureValue';
import { VoiceSessionCurves } from './VoiceSessionCurves';
import type { VoiceReading } from './VoiceReading';

/**
 * VoiceReadingBuilder - turns the encounter's prosody report into what the
 * Voice tab reads: a verdict, then the changes ranked by gap and the aspects
 * that stay usual. The gap level compares the distance to the habit median
 * with the band half-width (1 = on the band edge).
 */
export class VoiceReadingBuilder {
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

    private static readonly MILLISECONDS_PER_MINUTE = 60_000;

    public static getAspectOf(kind: ProsodyMeasureKind): VoiceAspect | null {
        return VoiceReadingBuilder.ASPECTS[kind] ?? null;
    }

    public build(report: EncounterProsodyComparison | null, isProcessing = false): VoiceReading {
        if (report === null || report.measures.length === 0) {
            return isProcessing ? new ProcessingVoiceReading() : new UnavailableVoiceReading();
        }
        const values = this.getValuesOf(report.measures, report.talkTimePercent);
        const curves = new VoiceSessionCurves(report.pitch, report.articulation, report.intensity, report.durationMinutes);
        const issues = this.getIssuesOf(report);
        if (issues.length > 0) {
            return new NotComparableVoiceReading(issues, values, curves, report.voiceRegistries);
        }
        if (!report.status.hasHabit()) {
            return new BuildingVoiceReading(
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
                .map((measure) => VoiceReadingBuilder.getAspectOf(measure.kind))
                .filter((aspect): aspect is VoiceAspect => aspect !== null),
        );
        const changedAspects = new Set(changes.map((change) => change.aspect));
        const usualAspects = VoiceReadingBuilder.ASPECT_ORDER.filter(
            (aspect) => measuredAspects.has(aspect) && !changedAspects.has(aspect),
        );

        return new ComparedVoiceReading(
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

    public getLevelOf(gapRatio: number): VoiceGapLevel {
        if (gapRatio >= VoiceReadingBuilder.STRONG_GAP_FROM) {
            return VoiceGapLevel.Strong;
        }

        return gapRatio >= VoiceReadingBuilder.CLEAR_GAP_FROM ? VoiceGapLevel.Clear : VoiceGapLevel.Slight;
    }

    private buildChange(measure: ProsodyMeasure): VoiceChange | null {
        const habit = measure.habit;
        const aspect = VoiceReadingBuilder.getAspectOf(measure.kind);
        if (habit === null || aspect === null || !measure.isOutOfHabit()) {
            return null;
        }
        const direction = habit.getShiftDirectionOf(measure.value) ?? ShiftDirection.Up;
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
            this.getLevelOf(gapRatio),
            measure.trend?.nbEncounters ?? 1,
            measure.recent.map((mark) => this.toRecentMark(mark)),
        );
    }

    /** Same floors as the history, so an encounter that could not join the habit is never compared with it. */
    private getIssuesOf(report: EncounterProsodyComparison): VoiceComparabilityIssue[] {
        const issues: VoiceComparabilityIssue[] = [];
        const hasEnoughSpeech =
            report.status.hasSufficientVoicedCoverage &&
            report.status.spokenMinutes * VoiceReadingBuilder.MILLISECONDS_PER_MINUTE >=
                PatientHabitHistoryLoader.MIN_SPOKEN_MS;
        if (!hasEnoughSpeech) {
            issues.push(VoiceComparabilityIssue.NotEnoughSpeech);
        }
        if (
            report.signalToNoiseDb === null ||
            report.signalToNoiseDb < PatientHabitHistoryLoader.MIN_COMPARABLE_SIGNAL_TO_NOISE_DB
        ) {
            issues.push(VoiceComparabilityIssue.NoisyRoom);
        }
        if (report.habitDeviceModel !== '' && report.deviceModel !== report.habitDeviceModel) {
            issues.push(VoiceComparabilityIssue.OtherDevice);
        }

        return issues;
    }

    /** The monitored measures grouped by aspect in reading order, then the talk-time context last. */
    private getValuesOf(measures: readonly ProsodyMeasure[], talkTimePercent: number | null): VoiceMeasureValue[] {
        const values: VoiceMeasureValue[] = [];
        for (const measure of measures) {
            const aspect = VoiceReadingBuilder.getAspectOf(measure.kind);
            if (aspect !== null) {
                values.push(new VoiceMeasureValue(measure.kind, aspect, measure.value));
            } else if (measure.kind === ProsodyMeasureKind.TalkTime) {
                values.push(new VoiceMeasureValue(measure.kind, null, measure.value));
            }
        }
        if (talkTimePercent !== null && !values.some((value) => value.kind === ProsodyMeasureKind.TalkTime)) {
            values.push(new VoiceMeasureValue(ProsodyMeasureKind.TalkTime, null, talkTimePercent));
        }
        const rank = (value: VoiceMeasureValue): number =>
            value.aspect === null ? VoiceReadingBuilder.ASPECT_ORDER.length : VoiceReadingBuilder.ASPECT_ORDER.indexOf(value.aspect);

        return values.sort((left, right) => rank(left) - rank(right));
    }

    private toRecentMark(mark: ProsodyRecentMark): RecentMark {
        switch (mark) {
            case ProsodyRecentMark.InRange:
                return RecentMark.InRange;
            case ProsodyRecentMark.OutOfRange:
                return RecentMark.OutOfRange;
            case ProsodyRecentMark.Missing:
                return RecentMark.Missing;
        }
    }
}

Container.register(VoiceReadingBuilder, () => new VoiceReadingBuilder());
