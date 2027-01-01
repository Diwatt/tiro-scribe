import { Localization } from '@/Localization';
import { EncounterComparabilityIssue, ProsodyMeasureKind, ShiftDirection } from '@/Pipeline';
import { VoiceAspect } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceAspect';
import { VoiceGapLevel } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceGapLevel';
import { MeasureComparison } from '@/ViewModel/Voice/History/Value/MeasureComparison';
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

    it('rounds a value as its figure shows it, with the matching step', () => {
        expect(VoiceFormatter.roundValue(ProsodyMeasureKind.MedianPitch, 118.6)).toBe(119);
        expect(VoiceFormatter.roundValue(ProsodyMeasureKind.LongPauses, 0.04)).toBe(0);
        expect(VoiceFormatter.getDisplayStep(ProsodyMeasureKind.MedianPitch)).toBe(1);
        expect(VoiceFormatter.getDisplayStep(ProsodyMeasureKind.LongPauses)).toBeCloseTo(0.1);
    });

    it('titles a change as it reads inside a sentence', () => {
        expect(VoiceFormatter.getStandaloneTitle(LL, ProsodyMeasureKind.MedianPitch, ShiftDirection.Up)).toBe(
            LL.voiceTab.headlineMedianPitchUp(),
        );
        expect(VoiceFormatter.getStandaloneTitle(LL, ProsodyMeasureKind.MedianPitch, ShiftDirection.Down)).toBe(
            LL.voiceTab.headlineMedianPitchDown(),
        );
    });

    describe('getEarlierHeadline', () => {
        const differenceOf = (kind: ProsodyMeasureKind): MeasureComparison =>
            new MeasureComparison(kind, 1, 1, ShiftDirection.Up, 1, 1);
        const pitch = differenceOf(ProsodyMeasureKind.MedianPitch);
        const pauses = differenceOf(ProsodyMeasureKind.LongPauses);
        const rate = differenceOf(ProsodyMeasureKind.ArticulationRate);

        it('says the voice matches the earlier encounters without any difference', () => {
            const headline = VoiceFormatter.getEarlierHeadline(LL, [], true);

            expect(headline.title).toBe(LL.voiceTab.earlierStableTitle());
            expect(headline.isStable).toBe(true);
        });

        it('names one difference, and the rest only when something else was compared', () => {
            expect(VoiceFormatter.getEarlierHeadline(LL, [pitch], true).detail).toBe(LL.voiceTab.earlierRest());
            expect(VoiceFormatter.getEarlierHeadline(LL, [pitch], false).detail).toBeNull();
            expect(VoiceFormatter.getEarlierHeadline(LL, [pitch], false).title).toBe(
                LL.voiceTab.headlineOne({ first: LL.voiceTab.headlineMedianPitchUp() }),
            );
        });

        it('names two differences together and counts the others beyond', () => {
            expect(VoiceFormatter.getEarlierHeadline(LL, [pitch, pauses], false).title).toBe(
                LL.voiceTab.headlineTwo({
                    first: LL.voiceTab.headlineMedianPitchUp(),
                    second: VoiceFormatter.lowerFirst(LL.voiceTab.headlineLongPausesUp()),
                }),
            );
            expect(VoiceFormatter.getEarlierHeadline(LL, [pitch, pauses, rate], true).detail).toBe(
                LL.voiceTab.earlierMoreMany({ count: 2 }),
            );
        });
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
