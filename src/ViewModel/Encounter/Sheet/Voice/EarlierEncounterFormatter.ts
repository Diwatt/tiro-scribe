import { Container } from '@/Core/Container';
import { Localization, type TranslationFunctions } from '@/Localization';
import {
    type HabitStatus,
    ProsodyMeasureKind,
    type VoiceHistory,
    type VoiceHistoryPoint,
    type VoiceHistorySeries,
} from '@/Pipeline';
import { MeasureScaleView } from './Value/MeasureScaleView';
import { SetAsideView } from './Value/SetAsideView';
import { VoiceFormatter } from './VoiceFormatter';

/**
 * EarlierEncounterFormatter - this encounter next to the previous ones while
 * the habit is still learned: three positions on fixed scales, and the
 * encounters that do not count with their reason.
 */
export class EarlierEncounterFormatter {
    /*
     * ======================================================================
     * TODO(calibration) - THE SCALE BOUNDS ARE PROVISIONAL (DESIGN.md 3.3)
     * ----------------------------------------------------------------------
     * Same bounds for every subject and every encounter, never refitted to
     * the shown values. To set on real recordings before delivery.
     * Units: Hz, syllables per second, long pauses per minute.
     * ======================================================================
     */
    private static readonly LOW_BOUNDS: Readonly<Partial<Record<ProsodyMeasureKind, number>>> = {
        [ProsodyMeasureKind.ArticulationRate]: 2,
        [ProsodyMeasureKind.LongPauses]: 0,
        [ProsodyMeasureKind.MedianPitch]: 80,
    };
    private static readonly HIGH_BOUNDS: Readonly<Partial<Record<ProsodyMeasureKind, number>>> = {
        [ProsodyMeasureKind.ArticulationRate]: 6,
        [ProsodyMeasureKind.LongPauses]: 2.5,
        [ProsodyMeasureKind.MedianPitch]: 260,
    };
    private static readonly SCALE_ORDER: readonly ProsodyMeasureKind[] = [
        ProsodyMeasureKind.MedianPitch,
        ProsodyMeasureKind.ArticulationRate,
        ProsodyMeasureKind.LongPauses,
    ];

    public constructor(private readonly localization: Localization) {}

    /** An out-of-bounds value stays on the edge of its scale. */
    public static getPosition(kind: ProsodyMeasureKind, value: number): number {
        const low = EarlierEncounterFormatter.LOW_BOUNDS[kind] ?? 0;
        const high = EarlierEncounterFormatter.HIGH_BOUNDS[kind] ?? 1;

        return Math.min(1, Math.max(0, (value - low) / (high - low)));
    }

    public getPreviousLabel(status: HabitStatus): string {
        const Ll = this.localization.getLL();

        return status.nbComparableEncounters === 1
            ? Ll.voiceTab.scalePreviousOne()
            : Ll.voiceTab.scalePreviousMany({ count: status.nbComparableEncounters });
    }

    /** One line per measure held by this encounter and by at least one that counts. */
    public getScales(history: VoiceHistory): readonly MeasureScaleView[] {
        const Ll = this.localization.getLL();

        return EarlierEncounterFormatter.SCALE_ORDER.map((kind) => history.getSeries(kind))
            .filter((series): series is VoiceHistorySeries => series !== null)
            .map((series) => this.getScale(series, Ll))
            .filter((scale): scale is MeasureScaleView => scale !== null);
    }

    public getSetAside(history: VoiceHistory): SetAsideView | null {
        const Ll = this.localization.getLL();
        const [series] = history.series.values();
        const excludedPoints = (series?.points ?? []).filter((point) => point.isExcluded && !point.isCurrentEncounter);
        const latest = excludedPoints[excludedPoints.length - 1];
        if (latest === undefined) {
            return null;
        }

        return new SetAsideView(
            excludedPoints.length === 1
                ? Ll.voiceTab.setAsideOne()
                : Ll.voiceTab.setAsideMany({ count: excludedPoints.length }),
            this.getSetAsideDetail(latest, Ll),
        );
    }

    private getScale(series: VoiceHistorySeries, Ll: TranslationFunctions): MeasureScaleView | null {
        const currentValue = series.points.find((point) => point.isCurrentEncounter)?.value ?? null;
        const previousValues = series.points
            .filter((point) => !point.isCurrentEncounter && !point.isExcluded)
            .map((point) => point.value)
            .filter((value): value is number => value !== null);
        if (currentValue === null || previousValues.length === 0) {
            return null;
        }
        const name = VoiceFormatter.getMeasureName(Ll, series.kind);
        const low = VoiceFormatter.getScaleLow(Ll, series.kind);
        const high = VoiceFormatter.getScaleHigh(Ll, series.kind);

        return new MeasureScaleView(
            series.kind,
            name,
            low,
            high,
            Ll.voiceTab.scaleLabel({ name, low, high }),
            EarlierEncounterFormatter.getPosition(series.kind, currentValue),
            previousValues.map((value) => EarlierEncounterFormatter.getPosition(series.kind, value)),
        );
    }

    private getSetAsideDetail(point: VoiceHistoryPoint, Ll: TranslationFunctions): string {
        const date = point.date.local().format(Ll.voiceTab.setAsideDateFormat());
        if (point.exclusionReason === null) {
            return date;
        }

        return `${date} · ${VoiceFormatter.lowerFirst(VoiceFormatter.getIssue(Ll, point.exclusionReason))}`;
    }
}

Container.register(EarlierEncounterFormatter, () => new EarlierEncounterFormatter(Container.get(Localization)));
