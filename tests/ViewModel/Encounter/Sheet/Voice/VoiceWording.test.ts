import { Localization } from '@/Localization';
import { EncounterComparabilityIssue, ProsodyMeasureKind, ShiftDirection } from '@/Pipeline';
import { VoiceAspect } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceAspect';
import { VoiceGapLevel } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceGapLevel';
import { VoiceWording } from '@/ViewModel/Encounter/Sheet/Voice/VoiceWording';

const LL = new Localization().getTranslationFunctions('fr');

describe('VoiceWording', () => {
    it('words a change after its direction', () => {
        expect(VoiceWording.getTitle(LL, ProsodyMeasureKind.MedianPitch, ShiftDirection.Up)).toBe('Voix plus aiguë');
        expect(VoiceWording.getTitle(LL, ProsodyMeasureKind.MedianPitch, ShiftDirection.Down)).toBe('Voix plus grave');
    });

    it('gives each measure its unit', () => {
        expect(VoiceWording.getUnit(LL, ProsodyMeasureKind.LongPauses)).toBe('/min');
        expect(VoiceWording.getUnit(LL, ProsodyMeasureKind.MedianPitch)).toBe('Hz');
    });

    it('formats a value with the digits of its measure', () => {
        expect(VoiceWording.formatValue(ProsodyMeasureKind.MedianPitch, 186.4, 'fr')).toBe('186');
        expect(VoiceWording.formatValue(ProsodyMeasureKind.LongPauses, 1.84, 'fr')).toBe('1,8');
    });

    it('defines what each measure counts', () => {
        expect(VoiceWording.getDefinition(LL, ProsodyMeasureKind.ArticulationRate)).toBe(
            'Sa vitesse de parole, pauses exclues.',
        );
    });

    it('names each measure without direction', () => {
        expect(VoiceWording.getMeasureName(LL, ProsodyMeasureKind.ArticulationRate)).toBe('Débit d’articulation');
    });

    it('names aspects, levels and comparability issues', () => {
        expect(VoiceWording.getAspectName(LL, VoiceAspect.VoiceQuality)).toBe('Qualité de la voix');
        expect(VoiceWording.getLevelName(LL, VoiceGapLevel.Clear)).toBe('net');
        expect(VoiceWording.getIssue(LL, EncounterComparabilityIssue.NoisyRoom)).toBe('Trop de bruit de fond');
        expect(VoiceWording.getIssue(LL, EncounterComparabilityIssue.UnmeasurableNoiseFloor)).toBe(
            'Bruit de fond non mesurable : pas assez de silences dans la séance',
        );
        expect(VoiceWording.getIssue(LL, EncounterComparabilityIssue.OutdatedMeasures)).toBe(
            'Mesures d’une autre version d’analyse',
        );
    });

    it('refuses wording for a measure that is no longer exposed in the Voice tab', () => {
        expect(() => VoiceWording.getUnit(LL, ProsodyMeasureKind.RelativeIntensity)).toThrow();
        expect(() => VoiceWording.getTitle(LL, ProsodyMeasureKind.TalkTime, ShiftDirection.Up)).toThrow();
    });

    it('says since when a change lasts, one encounter or several', () => {
        expect(VoiceWording.getSince(LL, 1)).toBe('cette séance');
        expect(VoiceWording.getSince(LL, 3)).toBe('3 séances');
    });

    it('says for how long a change stays out of the habit, one encounter or several', () => {
        expect(VoiceWording.getRecentSince(LL, 1)).toBe('Hors de son habitude à cette séance.');
        expect(VoiceWording.getRecentSince(LL, 3)).toBe('Hors de son habitude depuis 3 séances.');
    });
});
