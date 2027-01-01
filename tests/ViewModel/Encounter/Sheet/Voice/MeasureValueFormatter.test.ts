import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { HabitRange, ProsodyMeasure, ProsodyMeasureKind } from '@/Pipeline';
import { MeasureValueFormatter } from '@/ViewModel/Encounter/Sheet/Voice/MeasureValueFormatter';
import { VoiceAspect } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceAspect';
import { VoiceFormatter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceFormatter';

const localization = new Localization();
const locale = localization.getLocale();
const Ll: TranslationFunctions = localization.getLL();

const measureOf = (kind: ProsodyMeasureKind, value: number): ProsodyMeasure =>
    new ProsodyMeasure(kind, value, new HabitRange(value - 5, value + 5, value, 1), []);

const valuesOf = (measures: readonly ProsodyMeasure[], talkTimePercent: number | null = null) =>
    MeasureValueFormatter.getValues(measures, talkTimePercent, Ll, locale);

describe('MeasureValueFormatter', () => {
    it('keeps the monitored measures grouped by aspect in reading order, then the talk time', () => {
        const values = valuesOf([
            measureOf(ProsodyMeasureKind.VoicePeriodicity, 8),
            measureOf(ProsodyMeasureKind.TalkTime, 42),
            measureOf(ProsodyMeasureKind.LongPauses, 1),
            measureOf(ProsodyMeasureKind.ArticulationRate, 5),
            measureOf(ProsodyMeasureKind.MedianPitch, 196),
        ]);

        expect(values.map((value) => value.kind)).toEqual([
            ProsodyMeasureKind.MedianPitch,
            ProsodyMeasureKind.ArticulationRate,
            ProsodyMeasureKind.LongPauses,
            ProsodyMeasureKind.VoicePeriodicity,
            ProsodyMeasureKind.TalkTime,
        ]);
        expect(values.map((value) => value.aspect)).toEqual([
            VoiceAspect.Pitch,
            VoiceAspect.Pace,
            VoiceAspect.Pauses,
            VoiceAspect.VoiceQuality,
            null,
        ]);
        expect(values[0].value).toBe(196);
    });

    it('names each measure with its formatted value and unit', () => {
        const [value] = valuesOf([measureOf(ProsodyMeasureKind.MedianPitch, 196)]);

        expect(value.name).toBe(VoiceFormatter.getMeasureName(Ll, ProsodyMeasureKind.MedianPitch));
        expect(value.valueLabel).toBe(
            `${VoiceFormatter.formatValue(ProsodyMeasureKind.MedianPitch, 196, locale)} ${VoiceFormatter.getUnit(Ll, ProsodyMeasureKind.MedianPitch)}`,
        );
        expect(value.note).toBe(VoiceFormatter.getMeasureNote(Ll, ProsodyMeasureKind.MedianPitch));
    });

    it('appends the talk-time context from the report when no measure carries it', () => {
        const values = valuesOf([measureOf(ProsodyMeasureKind.MedianPitch, 196)], 42);

        expect(values.map((value) => value.kind)).toEqual([ProsodyMeasureKind.MedianPitch, ProsodyMeasureKind.TalkTime]);
        expect(values[1].value).toBe(42);
        expect(values[1].aspect).toBeNull();
    });

    it('keeps the talk time the measure carries over the report context', () => {
        const values = valuesOf([measureOf(ProsodyMeasureKind.TalkTime, 63)], 42);

        expect(values).toHaveLength(1);
        expect(values[0].value).toBe(63);
    });

    it('drops a context measure other than the talk time', () => {
        const values = valuesOf([
            measureOf(ProsodyMeasureKind.MedianPitch, 196),
            measureOf(ProsodyMeasureKind.RelativeIntensity, 99),
        ]);

        expect(values.map((value) => value.kind)).toEqual([ProsodyMeasureKind.MedianPitch]);
    });
});
