import { Container } from '@/Core/Container';
import type { EncounterPatient } from '@/Entity';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import {
    HabitStatus,
    ProsodyMeasureKind,
    ShiftDirection,
    type VoiceHistory,
    type VoiceHistoryBand,
    type VoiceHistoryPoint,
    type VoiceHistorySeries,
} from '@/Pipeline';
import type { VoiceAspect } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceAspect';
import { VoiceHeadline } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceHeadline';
import { VoiceFormatter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceFormatter';
import { VoiceTabPresenter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceTabPresenter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { EarlierEncounterFormatter } from './EarlierEncounterFormatter';
import { EarlierValueComparator } from './EarlierValueComparator';
import { AspectView } from './Value/AspectView';
import type { MeasureComparison } from './Value/MeasureComparison';
import { MeasureView } from './Value/MeasureView';
import { SubjectHeadingView } from './Value/SubjectHeadingView';
import { HabitBandView } from './Value/HabitBandView';
import { PointTone } from './Value/PointTone';
import { PointView } from './Value/PointView';
import { TimelineDot } from './Value/TimelineDot';
import { TimelineView } from './Value/TimelineView';
import { VoiceHistoryView } from './Value/VoiceHistoryView';

/**
 * VoiceHistoryPresenter - the voice history in everyday words: one sentence on
 * the read encounter, a dot per encounter, then a row per aspect of the voice.
 * Nothing reads as a habit before the habit exists.
 */
export class VoiceHistoryPresenter {
    /** Inside an aspect, its first measure is the one its row draws by default. */
    public static readonly MEASURE_ORDER: readonly ProsodyMeasureKind[] = [
        ProsodyMeasureKind.MedianPitch,
        ProsodyMeasureKind.PitchVariability,
        ProsodyMeasureKind.ArticulationRate,
        ProsodyMeasureKind.LongPauses,
        ProsodyMeasureKind.VoicePeriodicity,
        ProsodyMeasureKind.HighFrequencyEnergyRatio,
    ];

    public constructor(
        private readonly localization: Localization,
        private readonly patientFormatter: PatientFormatter,
        private readonly earlierEncounterFormatter: EarlierEncounterFormatter,
        private readonly earlierValueComparator: EarlierValueComparator,
    ) {}

    public getFailureMessage(): string {
        return this.localization.getLL().voiceHistory.loadFailed();
    }

    /** `isFromEncounter` rings the encounter the screen was opened from; the subject sheet has none. */
    public getView(subject: EncounterPatient | null, history: VoiceHistory, isFromEncounter = true): VoiceHistoryView {
        const Ll = this.localization.getLL();
        const comparisons = this.earlierValueComparator.compareAll(history);
        const points = VoiceHistoryPresenter.getEncounterPoints(history);
        const isSetAside = VoiceHistoryPresenter.getCurrentPoint(points)?.isExcluded ?? false;
        const usualLabel = this.getUsualLabel(history, comparisons, Ll);
        const measures = VoiceHistoryPresenter.getOrderedSeries(history).map((series) =>
            this.getMeasure(series, comparisons, usualLabel, isFromEncounter, Ll),
        );
        const aspects = this.getAspects(measures, comparisons, history, isSetAside, Ll);

        return new VoiceHistoryView(
            new SubjectHeadingView(
                this.patientFormatter.getSubjectName(subject),
                this.getSubtitle(points, Ll),
                this.getContext(points, isFromEncounter, Ll),
            ),
            this.getHeadline(history, comparisons, aspects, Ll),
            history.habitStatus.hasHabit() || isSetAside
                ? null
                : this.earlierEncounterFormatter.getHabitProgress(history.habitStatus),
            this.getTimeline(points, measures, usualLabel, Ll),
            aspects,
            this.getFootnote(history, points, isSetAside, Ll),
        );
    }

    private static getCurrentPoint(points: readonly VoiceHistoryPoint[]): VoiceHistoryPoint | null {
        return points.find((point) => point.isCurrentEncounter) ?? null;
    }

    /** Every series holds the same encounters: the first one gives their dates and reasons. */
    private static getEncounterPoints(history: VoiceHistory): readonly VoiceHistoryPoint[] {
        const [series] = history.series.values();

        return series?.points ?? [];
    }

    private static getOrderedSeries(history: VoiceHistory): readonly VoiceHistorySeries[] {
        return VoiceHistoryPresenter.MEASURE_ORDER.map((kind) => history.getSeries(kind)).filter(
            (series): series is VoiceHistorySeries => series !== null,
        );
    }

    private getAspect(
        aspect: VoiceAspect,
        measures: readonly MeasureView[],
        comparisons: readonly MeasureComparison[],
        history: VoiceHistory,
        isSetAside: boolean,
        Ll: TranslationFunctions,
    ): AspectView | null {
        const [firstMeasure] = measures;
        if (firstMeasure === undefined) {
            return null;
        }
        const name = VoiceFormatter.getAspectName(Ll, aspect);
        const ownComparisons = comparisons.filter((comparison) =>
            measures.some((measure) => measure.kind === comparison.kind),
        );
        const [difference] = this.earlierValueComparator.getDifferences(ownComparisons);
        if (difference === undefined) {
            return new AspectView(
                aspect,
                name,
                this.getQuietStatus(measures, ownComparisons, history, isSetAside, Ll),
                PointTone.Usual,
                null,
                firstMeasure,
                measures,
            );
        }

        return new AspectView(
            aspect,
            name,
            this.getDifferenceStatus(difference, history, Ll),
            history.habitStatus.hasHabit() ? PointTone.Changed : PointTone.Different,
            this.getFigureLabel(difference, Ll),
            measures.find((measure) => measure.kind === difference.kind) ?? firstMeasure,
            measures,
        );
    }

    private getAspects(
        measures: readonly MeasureView[],
        comparisons: readonly MeasureComparison[],
        history: VoiceHistory,
        isSetAside: boolean,
        Ll: TranslationFunctions,
    ): readonly AspectView[] {
        return VoiceTabPresenter.ASPECT_ORDER.map((aspect) =>
            this.getAspect(
                aspect,
                measures.filter((measure) => VoiceTabPresenter.getAspect(measure.kind) === aspect),
                comparisons,
                history,
                isSetAside,
                Ll,
            ),
        ).filter((aspect): aspect is AspectView => aspect !== null);
    }

    private getContext(
        points: readonly VoiceHistoryPoint[],
        isFromEncounter: boolean,
        Ll: TranslationFunctions,
    ): string {
        const current = VoiceHistoryPresenter.getCurrentPoint(points);

        return isFromEncounter && current !== null
            ? Ll.voiceHistory.contextDate({ date: this.earlierEncounterFormatter.getDate(current.date, points) })
            : Ll.voiceHistory.contextLatest();
    }

    private getDifferenceStatus(
        difference: MeasureComparison,
        history: VoiceHistory,
        Ll: TranslationFunctions,
    ): string {
        const change = VoiceFormatter.getTitle(Ll, difference.kind, difference.direction ?? ShiftDirection.Up);

        return history.habitStatus.hasHabit()
            ? Ll.voiceHistory.statusChanged({ change, since: VoiceFormatter.getSince(Ll, difference.nbEncounters) })
            : Ll.voiceHistory.statusDifferent({ change });
    }

    /** Before the habit: the whole voice "than in their N earlier encounters", at most two differences named. */
    private getEarlierHeadline(
        differences: readonly MeasureComparison[],
        count: number,
        hasQuietAspect: boolean,
        Ll: TranslationFunctions,
    ): VoiceHeadline {
        const [first, second] = differences.map((difference) =>
            VoiceFormatter.getStandaloneTitle(Ll, difference.kind, difference.direction ?? ShiftDirection.Up),
        );
        if (first === undefined) {
            return new VoiceHeadline(Ll.voiceTab.earlierStableTitle(), null, true);
        }
        if (differences.length === 2 && second !== undefined) {
            return new VoiceHeadline(
                Ll.voiceHistory.headlineEarlierTwo({ first, second: VoiceFormatter.lowerFirst(second), count }),
                hasQuietAspect ? Ll.voiceTab.earlierRest() : null,
                false,
            );
        }
        const rest = hasQuietAspect ? Ll.voiceTab.earlierRest() : null;

        return new VoiceHeadline(
            Ll.voiceHistory.headlineEarlierOne({ first, count }),
            differences.length > 2 ? Ll.voiceTab.earlierMoreMany({ count: differences.length - 1 }) : rest,
            false,
        );
    }

    private getFigureLabel(difference: MeasureComparison, Ll: TranslationFunctions): string {
        const locale = this.localization.getLocale();
        const usual = VoiceFormatter.formatValue(difference.kind, difference.usualValue, locale);
        const value = VoiceFormatter.formatValue(difference.kind, difference.value, locale);

        return `${usual} → ${value} ${VoiceFormatter.getUnit(Ll, difference.kind)}`;
    }

    private getFootnote(
        history: VoiceHistory,
        points: readonly VoiceHistoryPoint[],
        isSetAside: boolean,
        Ll: TranslationFunctions,
    ): string | null {
        if (points.length === 0) {
            return null;
        }
        if (history.habitStatus.hasHabit()) {
            return Ll.voiceHistory.bandNote();
        }
        const setAside = this.earlierEncounterFormatter.getSetAsideSentence(history);
        if (isSetAside) {
            return setAside;
        }
        const pending = Ll.voiceHistory.bandPending({ total: HabitStatus.REQUIRED_ENCOUNTERS });

        return setAside === null ? pending : `${pending} ${setAside}`;
    }

    /** With a habit: each change and how long it lasts, at most two named. */
    private getHabitHeadline(
        changes: readonly MeasureComparison[],
        hasQuietAspect: boolean,
        Ll: TranslationFunctions,
    ): VoiceHeadline {
        const [first, second] = changes.map((change) => {
            const title = VoiceFormatter.getTitle(Ll, change.kind, change.direction ?? ShiftDirection.Up);

            return change.nbEncounters > 1
                ? Ll.voiceHistory.clauseSinceMany({ change: title, count: change.nbEncounters })
                : title;
        });
        if (first === undefined) {
            return new VoiceHeadline(Ll.voiceHistory.headlineStable(), null, true);
        }
        const rest = hasQuietAspect ? Ll.voiceTab.restUsual() : null;
        if (changes.length === 2 && second !== undefined) {
            return new VoiceHeadline(
                Ll.voiceTab.headlineTwo({ first, second: VoiceFormatter.lowerFirst(second) }),
                rest,
                false,
            );
        }

        return new VoiceHeadline(
            Ll.voiceTab.headlineOne({ first }),
            changes.length > 2 ? Ll.voiceTab.headlineMoreMany({ count: changes.length - 1 }) : rest,
            false,
        );
    }

    private getHabitRangeLabel(kind: ProsodyMeasureKind, band: VoiceHistoryBand, Ll: TranslationFunctions): string {
        const locale = this.localization.getLocale();

        return Ll.voiceHistory.habitRange({
            low: VoiceFormatter.formatValue(kind, band.lower, locale),
            high: VoiceFormatter.formatValue(kind, band.upper, locale),
            unit: VoiceFormatter.getUnit(Ll, kind),
        });
    }

    private getHeadline(
        history: VoiceHistory,
        comparisons: readonly MeasureComparison[],
        aspects: readonly AspectView[],
        Ll: TranslationFunctions,
    ): VoiceHeadline {
        const points = VoiceHistoryPresenter.getEncounterPoints(history);
        const reason = VoiceHistoryPresenter.getCurrentPoint(points)?.exclusionReason ?? null;
        if (reason !== null) {
            return new VoiceHeadline(
                Ll.voiceTab.notComparableTitle(),
                `${VoiceFormatter.getIssue(Ll, reason)}. ${Ll.voiceTab.notComparableBody()}`,
                false,
            );
        }
        const differences = this.earlierValueComparator.getDifferences(comparisons);
        const hasQuietAspect = aspects.some(
            (aspect) =>
                aspect.tone === PointTone.Usual && comparisons.some((comparison) => aspect.hasMeasure(comparison.kind)),
        );
        if (history.habitStatus.hasHabit()) {
            return this.getHabitHeadline(differences, hasQuietAspect, Ll);
        }
        if (comparisons.length === 0) {
            return new VoiceHeadline(
                Ll.voiceTab.buildingTitle(),
                Ll.voiceTab.buildingFirstBody({ total: HabitStatus.REQUIRED_ENCOUNTERS }),
                false,
            );
        }

        return this.getEarlierHeadline(differences, history.habitStatus.nbComparableEncounters, hasQuietAspect, Ll);
    }

    private getMeasure(
        series: VoiceHistorySeries,
        comparisons: readonly MeasureComparison[],
        usualLabel: string,
        isFromEncounter: boolean,
        Ll: TranslationFunctions,
    ): MeasureView {
        const band = series.habit;
        const comparison = comparisons.find((candidate) => candidate.kind === series.kind) ?? null;
        const points = series.points.map((point) =>
            this.getPoint(point, series, VoiceHistoryPresenter.getTone(point, band, comparison), isFromEncounter, Ll),
        );

        return new MeasureView(
            series.kind,
            VoiceFormatter.getMeasureName(Ll, series.kind),
            VoiceFormatter.getDefinition(Ll, series.kind),
            points,
            new HabitBandView(
                band?.lower ?? null,
                band?.upper ?? null,
                band === null ? null : this.getHabitRangeLabel(series.kind, band, Ll),
                usualLabel,
            ),
            points[0]?.dateLabel ?? '',
            points[points.length - 1]?.dateLabel ?? '',
        );
    }

    private getPoint(
        point: VoiceHistoryPoint,
        series: VoiceHistorySeries,
        tone: PointTone,
        isFromEncounter: boolean,
        Ll: TranslationFunctions,
    ): PointView {
        const locale = this.localization.getLocale();
        const valueLabel =
            point.value === null
                ? '—'
                : `${VoiceFormatter.formatValue(series.kind, point.value, locale)} ${VoiceFormatter.getUnit(Ll, series.kind)}`;

        return new PointView(
            point.encounterId,
            this.earlierEncounterFormatter.getDate(point.date, series.points),
            point.value,
            valueLabel,
            tone,
            point.exclusionReason === null ? null : VoiceFormatter.getIssue(Ll, point.exclusionReason),
            isFromEncounter && point.isCurrentEncounter,
        );
    }

    private getQuietStatus(
        measures: readonly MeasureView[],
        comparisons: readonly MeasureComparison[],
        history: VoiceHistory,
        isSetAside: boolean,
        Ll: TranslationFunctions,
    ): string {
        if (measures.every((measure) => measure.getPlottedPoints().length === 0)) {
            return Ll.voiceHistory.statusNotMeasured();
        }
        if (isSetAside) {
            return Ll.voiceHistory.statusSetAside();
        }
        const [comparison] = comparisons;
        if (comparison === undefined) {
            return Ll.voiceHistory.statusNotCompared();
        }
        if (history.habitStatus.hasHabit()) {
            return Ll.voiceHistory.statusUsual();
        }
        const isNone =
            comparison.kind === ProsodyMeasureKind.LongPauses &&
            VoiceFormatter.roundValue(comparison.kind, comparison.value) === 0;

        return isNone ? Ll.voiceHistory.statusAlikeNone() : Ll.voiceHistory.statusAlike();
    }

    private getSubtitle(points: readonly VoiceHistoryPoint[], Ll: TranslationFunctions): string {
        const [firstPoint] = points;
        if (firstPoint === undefined) {
            return Ll.voiceHistory.noSessions();
        }
        const date = this.earlierEncounterFormatter.getDate(firstPoint.date, points);

        return points.length === 1
            ? Ll.voiceHistory.sessionsSinceOne({ date })
            : Ll.voiceHistory.sessionsSinceMany({ count: points.length, date });
    }

    private getTimeline(
        points: readonly VoiceHistoryPoint[],
        measures: readonly MeasureView[],
        usualLabel: string,
        Ll: TranslationFunctions,
    ): TimelineView {
        const dots = points.map((point, index) => {
            const tones = measures.map((measure) => measure.points[index]?.tone ?? PointTone.Usual);
            const tone = tones.find((candidate) => candidate !== PointTone.Usual) ?? PointTone.Usual;

            return new TimelineDot(point.encounterId, tone);
        });
        const nbExcluded = dots.filter((dot) => dot.tone === PointTone.Excluded).length;
        const nbUsual = dots.filter((dot) => dot.tone === PointTone.Usual).length;
        const firstPoint = points[0];
        const lastPoint = points[points.length - 1];

        return new TimelineView(
            dots,
            firstPoint === undefined ? '' : this.earlierEncounterFormatter.getDate(firstPoint.date, points),
            lastPoint === undefined ? '' : this.earlierEncounterFormatter.getDate(lastPoint.date, points),
            usualLabel,
            Ll.voiceHistory.timelineLabel({
                count: dots.length,
                changed: dots.length - nbExcluded - nbUsual,
                excluded: nbExcluded,
            }),
        );
    }

    private static getTone(
        point: VoiceHistoryPoint,
        band: VoiceHistoryBand | null,
        comparison: MeasureComparison | null,
    ): PointTone {
        if (point.isExcluded) {
            return PointTone.Excluded;
        }
        if (band !== null) {
            return point.value !== null && band.isOutOfRange(point.value) ? PointTone.Changed : PointTone.Usual;
        }

        return point.isCurrentEncounter && comparison !== null && comparison.direction !== null
            ? PointTone.Different
            : PointTone.Usual;
    }

    /** A grey dot claims nothing more than "one encounter" until something was compared. */
    private getUsualLabel(
        history: VoiceHistory,
        comparisons: readonly MeasureComparison[],
        Ll: TranslationFunctions,
    ): string {
        if (history.habitStatus.hasHabit()) {
            return Ll.voiceHistory.legendUsual();
        }

        return comparisons.length > 0 ? Ll.voiceHistory.legendEarlier() : Ll.voiceHistory.legendEncounter();
    }
}

Container.register(
    VoiceHistoryPresenter,
    () =>
        new VoiceHistoryPresenter(
            Container.get(Localization),
            Container.get(PatientFormatter),
            Container.get(EarlierEncounterFormatter),
            Container.get(EarlierValueComparator),
        ),
);
