import { Localization } from '@/Localization';
import { VoiceLevel } from '@/ViewModel/Encounter/Recording/Value/VoiceLevel';
import { VoiceLevelFormatter } from '@/ViewModel/Encounter/Recording/VoiceLevelFormatter';
import { VoiceLevelPalette } from '@/ViewModel/Encounter/Recording/Value/VoiceLevelPalette';
import { PaperInk } from '@/theme/PaperInk';

const localization = new Localization();
const formatter = new VoiceLevelFormatter(localization);
const ll = localization.getLL();
const fr = localization.getTranslationFunctions('fr');

describe('VoiceLevelFormatter', () => {
    it('words the listening state and gives it the gray color', () => {
        const reading = formatter.getView(VoiceLevel.Silence);

        expect(reading.title).toBe(ll.recording.listeningTitle());
        expect(reading.text).toBe(ll.recording.listeningText());
        expect(reading.color).toBe(PaperInk.VOICE_SILENCE);
        expect(reading.hasTitle()).toBe(true);
        expect(reading.hasActiveCircle()).toBe(false);
    });

    it('words a weak voice and gives it the muted ochre color', () => {
        const reading = formatter.getView(VoiceLevel.Weak);

        expect(reading.title).toBe(ll.recording.weakTitle());
        expect(reading.text).toBe(ll.recording.weakText());
        expect(reading.color).toBe(PaperInk.VOICE_WEAK);
        expect(reading.hasActiveCircle()).toBe(true);
    });

    it('keeps the current hint for the ideal level with the muted green color', () => {
        const reading = formatter.getView(VoiceLevel.Ideal);

        expect(reading.title).toBe(ll.recording.idealTitle());
        expect(reading.text).toBe(ll.recording.hint());
        expect(reading.color).toBe(PaperInk.VOICE_IDEAL);
        expect(reading.hasActiveCircle()).toBe(true);
    });

    it('words a strong voice and gives it the muted coral color', () => {
        const reading = formatter.getView(VoiceLevel.Strong);

        expect(reading.title).toBe(ll.recording.strongTitle());
        expect(reading.text).toBe(ll.recording.strongText());
        expect(reading.color).toBe(PaperInk.VOICE_STRONG);
        expect(reading.hasActiveCircle()).toBe(true);
    });

    it('shows the pause wording with no active circle', () => {
        const reading = formatter.getView(VoiceLevel.Paused);

        expect(reading.title).toBe(ll.recording.pausedTitle());
        expect(reading.text).toBe(ll.recording.pausedText());
        expect(reading.color).toBe(PaperInk.VOICE_SILENCE);
        expect(reading.hasActiveCircle()).toBe(false);
    });

    it('keeps the default hint with no title and no circle when the level is unavailable', () => {
        const reading = formatter.getView(VoiceLevel.Unavailable);

        expect(reading.title).toBe('');
        expect(reading.text).toBe(ll.recording.hint());
        expect(reading.hasTitle()).toBe(false);
        expect(reading.hasActiveCircle()).toBe(false);
    });

    it('keeps the exact French recording copy from the design', () => {
        expect(fr.recording.listeningTitle()).toBe("À l'écoute");
        expect(fr.recording.listeningText()).toBe("Personne ne parle pour l'instant.");
        expect(fr.recording.weakTitle()).toBe('Voix un peu faible');
        expect(fr.recording.weakText()).toBe(
            "L'enregistrement continue. Rapprocher le téléphone peut aider.",
        );
        expect(fr.recording.idealTitle()).toBe('Niveau idéal');
        expect(fr.recording.strongTitle()).toBe('Voix un peu forte');
        expect(fr.recording.strongText()).toBe(
            "L'enregistrement continue. Éloigner un peu le téléphone peut aider.",
        );
        expect(fr.recording.pausedTitle()).toBe('En pause');
        expect(fr.recording.pausedText()).toBe("Rien n'est enregistré.");
        expect(fr.recording.scaleWeak()).toBe('faible');
        expect(fr.recording.scaleIdeal()).toBe('idéal');
        expect(fr.recording.scaleStrong()).toBe('fort');
    });
});

describe('VoiceLevelPalette', () => {
    it('gives every level and special state its pastel color', () => {
        expect(VoiceLevelPalette.getColor(VoiceLevel.Silence)).toBe(PaperInk.VOICE_SILENCE);
        expect(VoiceLevelPalette.getColor(VoiceLevel.Weak)).toBe(PaperInk.VOICE_WEAK);
        expect(VoiceLevelPalette.getColor(VoiceLevel.Ideal)).toBe(PaperInk.VOICE_IDEAL);
        expect(VoiceLevelPalette.getColor(VoiceLevel.Strong)).toBe(PaperInk.VOICE_STRONG);
        expect(VoiceLevelPalette.getColor(VoiceLevel.Paused)).toBe(PaperInk.VOICE_SILENCE);
        expect(VoiceLevelPalette.getColor(VoiceLevel.Unavailable)).toBe(PaperInk.VOICE_SILENCE);
    });
});
