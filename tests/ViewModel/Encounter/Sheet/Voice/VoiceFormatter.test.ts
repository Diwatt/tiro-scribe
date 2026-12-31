import { Localization } from '@/Localization';
import { EncounterComparabilityIssue, ProsodyMeasureKind, ShiftDirection } from '@/Pipeline';
import { VoiceAspect } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceAspect';
import { VoiceGapLevel } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceGapLevel';
import { VoiceFormatter } from '@/ViewModel/Encounter/Sheet/Voice/VoiceFormatter';

const LL = new Localization().getTranslationFunctions('fr');

describe('VoiceFormatter', () => {
    it('words a change after its direction', () => {
        expect(VoiceFormatter.getTitle(LL, ProsodyMeasureKind.MedianPitch, ShiftDirection.Up)).toBe('Voix plus aiguë');
        expect(VoiceFormatter.getTitle(LL, ProsodyMeasureKind.MedianPitch, ShiftDirection.Down)).toBe('Voix plus grave');
    });

    it('gives each measure its unit', () => {
        expect(VoiceFormatter.getUnit(LL, ProsodyMeasureKind.LongPauses)).toBe('/min');
        expect(VoiceFormatter.getUnit(LL, ProsodyMeasureKind.MedianPitch)).toBe('Hz');
    });

    it('formats a value with the digits of its measure', () => {
        expect(VoiceFormatter.formatValue(ProsodyMeasureKind.MedianPitch, 186.4, 'fr')).toBe('186');
        expect(VoiceFormatter.formatValue(ProsodyMeasureKind.LongPauses, 1.84, 'fr')).toBe('1,8');
    });

    it('defines what each measure counts', () => {
        expect(VoiceFormatter.getDefinition(LL, ProsodyMeasureKind.ArticulationRate)).toBe(
            'Sa vitesse de parole, pauses exclues.',
        );
    });

    it('names each measure without direction', () => {
        expect(VoiceFormatter.getMeasureName(LL, ProsodyMeasureKind.ArticulationRate)).toBe('Débit de parole');
        expect(VoiceFormatter.getMeasureName(LL, ProsodyMeasureKind.MedianPitch)).toBe('Hauteur de voix');
    });

    it('notes what a measure leaves out or counts', () => {
        expect(VoiceFormatter.getMeasureNote(LL, ProsodyMeasureKind.ArticulationRate)).toBe('sans compter les pauses');
        expect(VoiceFormatter.getMeasureNote(LL, ProsodyMeasureKind.LongPauses)).toBe('plus de 2 secondes');
        expect(VoiceFormatter.getMeasureNote(LL, ProsodyMeasureKind.MedianPitch)).toBeNull();
    });

    it('words the low and high ends of each fixed scale', () => {
        expect(VoiceFormatter.getScaleLow(LL, ProsodyMeasureKind.MedianPitch)).toBe('grave');
        expect(VoiceFormatter.getScaleHigh(LL, ProsodyMeasureKind.MedianPitch)).toBe('aiguë');
        expect(VoiceFormatter.getScaleLow(LL, ProsodyMeasureKind.ArticulationRate)).toBe('lent');
        expect(VoiceFormatter.getScaleHigh(LL, ProsodyMeasureKind.ArticulationRate)).toBe('rapide');
        expect(VoiceFormatter.getScaleLow(LL, ProsodyMeasureKind.LongPauses)).toBe('rares');
        expect(VoiceFormatter.getScaleHigh(LL, ProsodyMeasureKind.LongPauses)).toBe('fréquentes');
    });

    it('names aspects, levels and comparability issues', () => {
        expect(VoiceFormatter.getAspectName(LL, VoiceAspect.VoiceQuality)).toBe('Qualité de la voix');
        expect(VoiceFormatter.getLevelName(LL, VoiceGapLevel.Clear)).toBe('net');
        expect(VoiceFormatter.getIssue(LL, EncounterComparabilityIssue.NoisyRoom)).toBe('Trop de bruit de fond');
        expect(VoiceFormatter.getIssue(LL, EncounterComparabilityIssue.UnmeasurableNoiseFloor)).toBe(
            'Bruit de fond non mesurable : pas assez de silences dans la séance',
        );
        expect(VoiceFormatter.getIssue(LL, EncounterComparabilityIssue.OutdatedMeasures)).toBe(
            'Mesures d’une autre version d’analyse',
        );
    });

    it('refuses wording for a measure that is no longer exposed in the Voice tab', () => {
        expect(() => VoiceFormatter.getUnit(LL, ProsodyMeasureKind.RelativeIntensity)).toThrow();
        expect(() => VoiceFormatter.getTitle(LL, ProsodyMeasureKind.TalkTime, ShiftDirection.Up)).toThrow();
    });

    it('says since when a change lasts, one encounter or several', () => {
        expect(VoiceFormatter.getSince(LL, 1)).toBe('cette séance');
        expect(VoiceFormatter.getSince(LL, 3)).toBe('3 séances');
    });

    it('says for how long a change stays out of the habit, one encounter or several', () => {
        expect(VoiceFormatter.getRecentSince(LL, 1)).toBe('Hors de son habitude à cette séance.');
        expect(VoiceFormatter.getRecentSince(LL, 3)).toBe('Hors de son habitude depuis 3 séances.');
    });
});
