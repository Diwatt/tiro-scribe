import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { VoiceLevel } from './Value/VoiceLevel';
import { VoiceLevelPalette } from './Value/VoiceLevelPalette';
import { VoiceLevelView } from './Value/VoiceLevelView';

/** VoiceLevelFormatter - the localized title and text of each stable voice-level reading. */
export class VoiceLevelFormatter {
    public constructor(private readonly localization: Localization) {}

    public getView(level: VoiceLevel): VoiceLevelView {
        const recording = this.localization.getLL().recording;
        switch (level) {
            case VoiceLevel.Silence:
                return new VoiceLevelView(
                    level,
                    recording.listeningTitle(),
                    recording.listeningText(),
                    VoiceLevelPalette.getColor(level),
                );
            case VoiceLevel.Weak:
                return new VoiceLevelView(
                    level,
                    recording.weakTitle(),
                    recording.weakText(),
                    VoiceLevelPalette.getColor(level),
                );
            case VoiceLevel.Ideal:
                return new VoiceLevelView(
                    level,
                    recording.idealTitle(),
                    recording.hint(),
                    VoiceLevelPalette.getColor(level),
                );
            case VoiceLevel.Strong:
                return new VoiceLevelView(
                    level,
                    recording.strongTitle(),
                    recording.strongText(),
                    VoiceLevelPalette.getColor(level),
                );
            case VoiceLevel.Paused:
                return new VoiceLevelView(
                    level,
                    recording.pausedTitle(),
                    recording.pausedText(),
                    VoiceLevelPalette.getColor(level),
                );
            case VoiceLevel.Unavailable:
                return new VoiceLevelView(level, '', recording.hint(), VoiceLevelPalette.getColor(level));
        }
    }
}

Container.register(VoiceLevelFormatter, () => new VoiceLevelFormatter(Container.get(Localization)));
