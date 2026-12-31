import { Container } from '@/Core/Container';
import type { EncounterPatient } from '@/Entity';
import { TiroScribeException } from '@/Exception';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import {
    EncounterComparabilityIssue,
    ProsodyMeasureKind,
    type VoiceHistory,
    type VoiceHistoryBand,
    type VoiceHistoryPoint,
    type VoiceHistorySeries,
} from '@/Pipeline';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { DecimalLabel } from '@/Localization';
import { MeasureView } from './Value/MeasureView';
import { PointView } from './Value/PointView';
import { VoiceHistoryView } from './Value/VoiceHistoryView';

type Wording = (Ll: TranslationFunctions) => string;

/**
 * VoiceHistoryPresenter - the everyday wording of the voice history screen:
 * measure names and units, short dates, readable values, the habit band and
 * the plain reason of each set-aside encounter.
 */
export class VoiceHistoryPresenter {
    /** Display order of the measures: pitch, pauses, speech rate, then voice quality. */
    public static readonly MEASURE_ORDER: readonly ProsodyMeasureKind[] = [
        ProsodyMeasureKind.MedianPitch,
        ProsodyMeasureKind.PitchVariability,
        ProsodyMeasureKind.LongPauses,
        ProsodyMeasureKind.ArticulationRate,
        ProsodyMeasureKind.HighFrequencyEnergyRatio,
        ProsodyMeasureKind.VoicePeriodicity,
    ];
    private static readonly FRACTION_DIGITS: Readonly<Partial<Record<ProsodyMeasureKind, number>>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: 1,
        [ProsodyMeasureKind.ArticulationRate]: 1,
        [ProsodyMeasureKind.VoicePeriodicity]: 1,
        [ProsodyMeasureKind.LongPauses]: 1,
        [ProsodyMeasureKind.MedianPitch]: 0,
        [ProsodyMeasureKind.PitchVariability]: 1,
    };
    private static readonly NAMES: Readonly<Partial<Record<ProsodyMeasureKind, Wording>>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: (Ll) => Ll.voiceTab.nameHighFrequencyEnergyRatio(),
        [ProsodyMeasureKind.ArticulationRate]: (Ll) => Ll.voiceTab.nameArticulationRate(),
        [ProsodyMeasureKind.VoicePeriodicity]: (Ll) => Ll.voiceTab.nameVoicePeriodicity(),
        [ProsodyMeasureKind.LongPauses]: (Ll) => Ll.voiceTab.nameLongPauses(),
        [ProsodyMeasureKind.MedianPitch]: (Ll) => Ll.voiceTab.nameMedianPitch(),
        [ProsodyMeasureKind.PitchVariability]: (Ll) => Ll.voiceTab.namePitchVariability(),
    };
    private static readonly UNITS: Readonly<Partial<Record<ProsodyMeasureKind, Wording>>> = {
        [ProsodyMeasureKind.HighFrequencyEnergyRatio]: (Ll) => Ll.voiceTab.unitDecibels(),
        [ProsodyMeasureKind.ArticulationRate]: (Ll) => Ll.voiceTab.unitSyllablesPerSecond(),
        [ProsodyMeasureKind.VoicePeriodicity]: (Ll) => Ll.voiceTab.unitDecibels(),
        [ProsodyMeasureKind.LongPauses]: (Ll) => Ll.voiceTab.unitPerMinute(),
        [ProsodyMeasureKind.MedianPitch]: (Ll) => Ll.voiceTab.unitHertz(),
        [ProsodyMeasureKind.PitchVariability]: (Ll) => Ll.voiceTab.unitSemitones(),
    };
    private static readonly ISSUES: Readonly<Record<EncounterComparabilityIssue, Wording>> = {
        [EncounterComparabilityIssue.NoisyRoom]: (Ll) => Ll.voiceTab.issueNoisyRoom(),
        [EncounterComparabilityIssue.UnmeasurableNoiseFloor]: (Ll) => Ll.voiceTab.issueUnmeasurableNoiseFloor(),
        [EncounterComparabilityIssue.NotEnoughSpeech]: (Ll) => Ll.voiceTab.issueNotEnoughSpeech(),
        [EncounterComparabilityIssue.OtherDevice]: (Ll) => Ll.voiceTab.issueOtherDevice(),
        [EncounterComparabilityIssue.OutdatedMeasures]: (Ll) => Ll.voiceTab.issueOutdatedMeasures(),
    };

    public constructor(
        private readonly localization: Localization,
        private readonly patientFormatter: PatientFormatter,
    ) {}

    public getFailureMessage(): string {
        return this.localization.getLL().voiceHistory.loadFailed();
    }

    /** `isFromEncounter` rings the encounter the screen was opened from; the subject sheet has none. */
    public getView(
        subject: EncounterPatient | null,
        history: VoiceHistory,
        isFromEncounter: boolean = true,
    ): VoiceHistoryView {
        const patientName = this.patientFormatter.getSubjectName(subject);
        const Ll = this.localization.getLL();
        const locale = this.localization.getLocale();
        const measures = this.getOrderedSeries(history).map((series) => 
            this.getMeasure(series, isFromEncounter, Ll, locale),
        );
        const hasSessions = measures.some((measure) => measure.points.length > 0);

        return new VoiceHistoryView(
            patientName,
            this.getSubtitle(history, Ll),
            Ll.voiceHistory.headlineContext(),
            this.getHeadline(history, measures, Ll),
            hasSessions ? Ll.voiceHistory.headlineDetail() : Ll.voiceHistory.noSessions(),
            measures,
            history.habitStatus.hasHabit(),
            this.getMissingHabitLabel(history, Ll),
            Ll.voiceHistory.bandNote(),
        );
    }

    private getHeadline(
        history: VoiceHistory,
        measures: readonly MeasureView[],
        Ll: TranslationFunctions,
    ): string {
        if (!history.habitStatus.hasHabit()) {
            return Ll.voiceHistory.headlineBuilding();
        }
        const nbChanges = measures.filter((measure) => measure.hasChange()).length;
        if (nbChanges === 0) {
            return Ll.voiceHistory.headlineStable();
        }

        return nbChanges === 1
            ? Ll.voiceHistory.headlineChangeOne()
            : Ll.voiceHistory.headlineChangeMany({ count: nbChanges });
    }

    private static getFormattedValue(kind: ProsodyMeasureKind, value: number, locale: string): string {
        return DecimalLabel.format(value, locale, VoiceHistoryPresenter.FRACTION_DIGITS[kind] ?? 0);
    }

    private static getRequired(
        record: Readonly<Partial<Record<ProsodyMeasureKind, Wording>>>,
        kind: ProsodyMeasureKind,
    ): Wording {
        const wording = record[kind];
        if (wording === undefined) {
            throw new TiroScribeException(`No voice history wording for measure '${kind}'`, 'VOICE_HISTORY_WORDING');
        }

        return wording;
    }

    private getMeasure(
        series: VoiceHistorySeries,
        isFromEncounter: boolean,
        Ll: TranslationFunctions,
        locale: string,
    ): MeasureView {
        const unit = VoiceHistoryPresenter.getRequired(VoiceHistoryPresenter.UNITS, series.kind)(Ll);
        const band = series.habit;
        const points = series.points.map((point) => 
            this.getPoint(point, series.kind, band, unit, isFromEncounter, Ll, locale),
        );
        const lastValuePoint = [...points].reverse().find((point) => point.value !== null) ?? null;
        const firstPoint = points[0];
        const lastPoint = points[points.length - 1];

        return new MeasureView(
            series.kind,
            VoiceHistoryPresenter.getRequired(VoiceHistoryPresenter.NAMES, series.kind)(Ll),
            unit,
            points,
            band?.lower ?? null,
            band?.upper ?? null,
            band === null ? null : this.getHabitRangeLabel(series.kind, band, unit, Ll, locale),
            lastValuePoint?.valueLabel ?? '—',
            firstPoint?.dateLabel ?? '',
            lastPoint?.dateLabel ?? '',
        );
    }

    private getHabitRangeLabel(
        kind: ProsodyMeasureKind,
        band: VoiceHistoryBand,
        unit: string,
        Ll: TranslationFunctions,
        locale: string,
    ): string {
        return Ll.voiceHistory.habitRange({
            low: VoiceHistoryPresenter.getFormattedValue(kind, band.lower, locale),
            high: VoiceHistoryPresenter.getFormattedValue(kind, band.upper, locale),
            unit,
        });
    }

    private getMissingHabitLabel(history: VoiceHistory, Ll: TranslationFunctions): string | null {
        if (history.habitStatus.hasHabit()) {
            return null;
        }
        const missing = history.habitStatus.getNbMissing();

        return missing === 1 ? Ll.voiceHistory.missingHabitOne() : Ll.voiceHistory.missingHabitMany({ count: missing });
    }

    private getOrderedSeries(history: VoiceHistory): VoiceHistorySeries[] {
        const ordered: VoiceHistorySeries[] = [];
        const remaining = [...history.series.values()];
        for (const kind of VoiceHistoryPresenter.MEASURE_ORDER) {
            const series = history.getSeries(kind);
            if (series !== null) {
                ordered.push(series);
                remaining.splice(remaining.indexOf(series), 1);
            }
        }

        return [...ordered, ...remaining];
    }

    private static isOutOfHabit(point: VoiceHistoryPoint, band: VoiceHistoryBand | null): boolean {
        if (point.isExcluded || point.value === null || band === null) {
            return false;
        }

        return band.isOutOfRange(point.value);
    }

    private getPoint(
        point: VoiceHistoryPoint,
        kind: ProsodyMeasureKind,
        band: VoiceHistoryBand | null,
        unit: string,
        isFromEncounter: boolean,
        Ll: TranslationFunctions,
        locale: string,
    ): PointView {
        const value = point.value;
        const valueLabel = value === null ? '—' : `${VoiceHistoryPresenter.getFormattedValue(kind, value, locale)} ${unit}`;
        const isOutOfHabit = VoiceHistoryPresenter.isOutOfHabit(point, band);

        return new PointView(
            point.encounterId,
            point.date.local().format(Ll.patientList.dateFormat()),
            value,
            valueLabel,
            isOutOfHabit,
            point.isExcluded,
            point.exclusionReason === null ? null : VoiceHistoryPresenter.ISSUES[point.exclusionReason](Ll),
            isFromEncounter && point.isCurrentEncounter,
        );
    }

    private getSubtitle(history: VoiceHistory, Ll: TranslationFunctions): string {
        const firstSeries = this.getOrderedSeries(history)[0] ?? null;
        const firstPoint = firstSeries?.points[0];
        if (firstPoint === undefined) {
            return Ll.voiceHistory.noSessions();
        }
        const date = firstPoint.date.local().format(Ll.patientList.dateFormat());
        const count = firstSeries?.points.length ?? 1;

        return count === 1
            ? Ll.voiceHistory.sessionsSinceOne({ date })
            : Ll.voiceHistory.sessionsSinceMany({ count, date });
    }
}

Container.register(
    VoiceHistoryPresenter,
    () => new VoiceHistoryPresenter(Container.get(Localization), Container.get(PatientFormatter)),
);
