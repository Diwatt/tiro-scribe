import { DecimalLabel, Localization } from '@/Localization';
import {
    EncounterContext,
    EncounterProsodyComparison,
    HabitStatus,
    ProsodyMeasureKind,
    ProsodyTrack,
    ProsodyTrackSet,
    RecordingContext,
    ShiftDirection,
} from '@/Pipeline';
import { VoiceAspect } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceAspect';
import { HabitReference } from '@/ViewModel/Encounter/Sheet/Voice/Value/HabitReference';
import { HabitShift } from '@/ViewModel/Encounter/Sheet/Voice/Value/HabitShift';
import { VoiceChange } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceChange';
import { VoiceGapLevel } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceGapLevel';
import { VoiceTechnicalFormatter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceTechnicalFormatter';
import { VoiceFormatter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceFormatter';

const localization = new Localization();
const locale = localization.getLocale();
const Ll = localization.getTranslationFunctions(locale);

const EMPTY_TRACK = new ProsodyTrack([], 0, 1);

const changeOf = (robustZScore: number): VoiceChange =>
    new VoiceChange(
        ProsodyMeasureKind.MedianPitch,
        VoiceAspect.Pitch,
        new HabitReference(160, 150, 170),
        new HabitShift(186, ShiftDirection.Up, robustZScore, 0.9, VoiceGapLevel.Slight),
        3,
        [],
    );

const reportOf = (): EncounterProsodyComparison =>
    new EncounterProsodyComparison(
        new HabitStatus(5, 30, true),
        [],
        new ProsodyTrackSet(EMPTY_TRACK, EMPTY_TRACK, EMPTY_TRACK),
        new RecordingContext(null, '', ''),
        2,
        new EncounterContext(30 * 60_000, null, null),
        [],
    );

describe('VoiceTechnicalFormatter', () => {
    it('lists the six technical rows in order with their labels', () => {
        const rows = VoiceTechnicalFormatter.getRows(Ll, locale, changeOf(1.26), reportOf());

        expect(rows.map((row) => row.label)).toEqual([
            Ll.voiceTab.technicalValue(),
            Ll.voiceTab.technicalHabit(),
            Ll.voiceTab.technicalGap(),
            Ll.voiceTab.technicalReference(),
            Ll.voiceTab.technicalSpoken(),
            Ll.voiceTab.technicalExcluded(),
        ]);
    });

    it('formats the value with the measure unit', () => {
        const rows = VoiceTechnicalFormatter.getRows(Ll, locale, changeOf(1.26), reportOf());
        const unit = VoiceFormatter.getUnit(Ll, ProsodyMeasureKind.MedianPitch);

        expect(rows[0].value).toBe(`${VoiceFormatter.formatValue(ProsodyMeasureKind.MedianPitch, 186, locale)} ${unit}`);
    });

    it('formats the habit range with its low and high bounds', () => {
        const rows = VoiceTechnicalFormatter.getRows(Ll, locale, changeOf(1.26), reportOf());
        const unit = VoiceFormatter.getUnit(Ll, ProsodyMeasureKind.MedianPitch);

        expect(rows[1].value).toBe(
            Ll.voiceTab.range({
                low: VoiceFormatter.formatValue(ProsodyMeasureKind.MedianPitch, 150, locale),
                high: VoiceFormatter.formatValue(ProsodyMeasureKind.MedianPitch, 170, locale),
                unit,
            }),
        );
    });

    it('formats the gap with the absolute robust z-score', () => {
        const rows = VoiceTechnicalFormatter.getRows(Ll, locale, changeOf(-1.26), reportOf());

        expect(rows[2].value).toBe(
            Ll.voiceTab.technicalGapValue({ amount: DecimalLabel.format(1.26, locale, 1) }),
        );
    });

    it('counts the habit encounters and the excluded turns', () => {
        const rows = VoiceTechnicalFormatter.getRows(Ll, locale, changeOf(1.26), reportOf());

        expect(rows[3].value).toBe('5');
        expect(rows[5].value).toBe('2');
    });

    it('words the spoken time in minutes', () => {
        const rows = VoiceTechnicalFormatter.getRows(Ll, locale, changeOf(1.26), reportOf());

        expect(rows[4].value).toBe(Ll.voiceTab.minutes({ minutes: 30 }));
    });
});
