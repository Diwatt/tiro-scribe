import { Localization } from '@/Localization';
import { ProsodyMeasureKind, ProsodyTrack, ShiftDirection } from '@/Pipeline';
import { VoiceAspect } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceAspect';
import { VoiceChange } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceChange';
import { VoiceGapLevel } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceGapLevel';
import { VoiceSessionCurves } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceSessionCurves';
import { VoiceTechnicalFormatter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceTechnicalFormatter';
import { VoiceWording } from '@/ViewModel/Encounter/Sheet/Voice/VoiceWording';
import { ComparedVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/ComparedVoiceView';
import { DecimalLabel } from '@/Localization';

const localization = new Localization();
const locale = localization.getLocale();
const Ll = localization.getTranslationFunctions(locale);

const EMPTY_TRACK = new ProsodyTrack([], 0, 1);

const changeOf = (robustZScore: number): VoiceChange =>
    new VoiceChange(
        ProsodyMeasureKind.MedianPitch,
        VoiceAspect.Pitch,
        ShiftDirection.Up,
        186,
        160,
        150,
        170,
        robustZScore,
        0.9,
        VoiceGapLevel.Slight,
        3,
        [],
    );

const readingOf = (): ComparedVoiceView =>
    new ComparedVoiceView([], [], 5, 30, 2, [], new VoiceSessionCurves(EMPTY_TRACK, EMPTY_TRACK, EMPTY_TRACK, 30));

describe('VoiceTechnicalFormatter', () => {
    it('lists the six technical rows in order with their labels', () => {
        const rows = VoiceTechnicalFormatter.getRows(Ll, locale, changeOf(1.26), readingOf());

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
        const rows = VoiceTechnicalFormatter.getRows(Ll, locale, changeOf(1.26), readingOf());
        const unit = VoiceWording.getUnit(Ll, ProsodyMeasureKind.MedianPitch);

        expect(rows[0].value).toBe(`${VoiceWording.formatValue(ProsodyMeasureKind.MedianPitch, 186, locale)} ${unit}`);
    });

    it('formats the habit range with its low and high bounds', () => {
        const rows = VoiceTechnicalFormatter.getRows(Ll, locale, changeOf(1.26), readingOf());
        const unit = VoiceWording.getUnit(Ll, ProsodyMeasureKind.MedianPitch);

        expect(rows[1].value).toBe(
            Ll.voiceTab.range({
                low: VoiceWording.formatValue(ProsodyMeasureKind.MedianPitch, 150, locale),
                high: VoiceWording.formatValue(ProsodyMeasureKind.MedianPitch, 170, locale),
                unit,
            }),
        );
    });

    it('formats the gap with the absolute robust z-score', () => {
        const rows = VoiceTechnicalFormatter.getRows(Ll, locale, changeOf(-1.26), readingOf());

        expect(rows[2].value).toBe(
            Ll.voiceTab.technicalGapValue({ amount: DecimalLabel.format(1.26, locale, 1) }),
        );
    });

    it('counts the habit encounters and the excluded turns', () => {
        const rows = VoiceTechnicalFormatter.getRows(Ll, locale, changeOf(1.26), readingOf());

        expect(rows[3].value).toBe('5');
        expect(rows[5].value).toBe('2');
    });

    it('words the spoken time in minutes', () => {
        const rows = VoiceTechnicalFormatter.getRows(Ll, locale, changeOf(1.26), readingOf());

        expect(rows[4].value).toBe(Ll.voiceTab.minutes({ minutes: 30 }));
    });
});
