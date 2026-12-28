import { Container } from '@/Core/Container';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { VoiceLevel } from './VoiceLevel';
import { VoiceLevelPalette } from './VoiceLevelPalette';
import { VoiceLevelReading } from './VoiceLevelReading';

/** VoiceLevelFormatter - the localized title and text of each stable voice-level reading. */
export class VoiceLevelFormatter {
    public constructor(private readonly localization: Localization) {}

    public getReadingOf(level: VoiceLevel): VoiceLevelReading {
        const recording = this.translationFunctions().recording;
        switch (level) {
            case VoiceLevel.Silence:
                return new VoiceLevelReading(
                    level,
                    recording.listeningTitle(),
                    recording.listeningText(),
                    VoiceLevelPalette.getColorOf(level),
                );
            case VoiceLevel.Weak:
                return new VoiceLevelReading(
                    level,
                    recording.weakTitle(),
                    recording.weakText(),
                    VoiceLevelPalette.getColorOf(level),
                );
            case VoiceLevel.Ideal:
                return new VoiceLevelReading(
                    level,
                    recording.idealTitle(),
                    recording.hint(),
                    VoiceLevelPalette.getColorOf(level),
                );
            case VoiceLevel.Strong:
                return new VoiceLevelReading(
                    level,
                    recording.strongTitle(),
                    recording.strongText(),
                    VoiceLevelPalette.getColorOf(level),
                );
            case VoiceLevel.Paused:
                return new VoiceLevelReading(
                    level,
                    recording.pausedTitle(),
                    recording.pausedText(),
                    VoiceLevelPalette.getColorOf(level),
                );
            case VoiceLevel.Unavailable:
                return new VoiceLevelReading(
                    level,
                    '',
                    recording.hint(),
                    VoiceLevelPalette.getColorOf(level),
                );
        }
    }

    private translationFunctions(): TranslationFunctions {
        return this.localization.getTranslationFunctions(this.localization.getLocale());
    }
}

Container.register(VoiceLevelFormatter, () => new VoiceLevelFormatter(Container.get(Localization)));
