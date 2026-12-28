import { PaperInk } from '@/theme/PaperInk';
import { VoiceLevel } from './VoiceLevel';

/** Soft pastel color of each stable voice-level reading. */
export class VoiceLevelPalette {
    public static getColorOf(level: VoiceLevel): string {
        switch (level) {
            case VoiceLevel.Weak:
                return PaperInk.VOICE_WEAK;
            case VoiceLevel.Ideal:
                return PaperInk.VOICE_IDEAL;
            case VoiceLevel.Strong:
                return PaperInk.VOICE_STRONG;
            case VoiceLevel.Silence:
            case VoiceLevel.Paused:
            case VoiceLevel.Unavailable:
                return PaperInk.VOICE_SILENCE;
        }
    }
}
