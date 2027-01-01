import { Localization } from '@/Localization';
import { ProsodyMeasureKind, ShiftDirection } from '@/Pipeline';
import { VoiceAspect } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceAspect';
import { HabitReference } from '@/ViewModel/Encounter/Sheet/Voice/Value/HabitReference';
import { HabitShift } from '@/ViewModel/Encounter/Sheet/Voice/Value/HabitShift';
import { VoiceChange } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceChange';
import { VoiceGapLevel } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceGapLevel';
import { VoiceFormatter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceFormatter';

const LOCALIZATION = new Localization();
const LL_FR = LOCALIZATION.getTranslationFunctions('fr');
const LL_EN = LOCALIZATION.getTranslationFunctions('en');

const makeChange = (kind: ProsodyMeasureKind, direction: ShiftDirection): VoiceChange =>
    new VoiceChange(
        kind,
        VoiceAspect.Pitch,
        new HabitReference(0, 0, 0),
        new HabitShift(0, direction, 0, 0, VoiceGapLevel.Slight),
        1,
        [],
    );

const PITCH_UP = makeChange(ProsodyMeasureKind.MedianPitch, ShiftDirection.Up);
const LONG_PAUSES_UP = makeChange(ProsodyMeasureKind.LongPauses, ShiftDirection.Up);
const FASTER_RATE = makeChange(ProsodyMeasureKind.ArticulationRate, ShiftDirection.Up);

describe('VoiceFormatter.getHeadline', () => {
    it('shows the stable wording and its body without any change', () => {
        const headline = VoiceFormatter.getHeadline(LL_FR, []);

        expect(headline.title).toBe(LL_FR.voiceTab.stableTitle());
        expect(headline.detail).toBe('Hauteur, débit, pauses et qualité de la voix dans son habitude.');
        expect(headline.isStable).toBe(true);
    });

    it('names the single change with no detail', () => {
        const headline = VoiceFormatter.getHeadline(LL_FR, [PITCH_UP]);

        expect(headline.title).toBe('Voix plus aiguë');
        expect(headline.detail).toBeNull();
        expect(headline.isStable).toBe(false);
    });

    it('names both changes in one sentence when there are exactly two', () => {
        const headline = VoiceFormatter.getHeadline(LL_FR, [PITCH_UP, LONG_PAUSES_UP]);

        expect(headline.title).toBe('Une voix plus aiguë, et plus de longues pauses.');
        expect(headline.detail).toBeNull();
        expect(headline.isStable).toBe(false);
    });

    it('keeps the strongest change and counts the others from three changes', () => {
        const headline = VoiceFormatter.getHeadline(LL_FR, [PITCH_UP, LONG_PAUSES_UP, FASTER_RATE]);

        expect(headline.title).toBe('Voix plus aiguë');
        expect(headline.detail).toBe('et 2 autres changements');
        expect(headline.isStable).toBe(false);
    });

    it('words the two-change sentence in English too', () => {
        const headline = VoiceFormatter.getHeadline(LL_EN, [PITCH_UP, LONG_PAUSES_UP]);

        expect(headline.title).toBe('A higher voice, and more long pauses.');
    });
});
