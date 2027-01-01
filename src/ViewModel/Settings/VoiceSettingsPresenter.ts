import { Container } from '@/Core/Container';
import type { CalibrationStatus } from '@/ViewModel/Onboarding/Value/CalibrationStatus';
import { SettingsFormatter } from '@/ViewModel/Settings/SettingsFormatter';
import { VoiceSettingsView } from './Value/VoiceSettingsView';

/** VoiceSettingsPresenter - the wording of the voice settings page: the
 * speaker model progress label and ratio from the raw percent. */
export class VoiceSettingsPresenter {
    public constructor(private readonly settingsFormatter: SettingsFormatter) {}

    public getView(
        status: CalibrationStatus,
        speakerModelProgress: number,
        isDone: boolean,
        isMicrophoneOnBluetooth: boolean,
        error: string | undefined,
    ): VoiceSettingsView {
        return new VoiceSettingsView(
            status,
            this.settingsFormatter.getPercentLabel(speakerModelProgress),
            this.settingsFormatter.getProgressRatio(speakerModelProgress),
            isDone,
            isMicrophoneOnBluetooth,
            error,
        );
    }
}

Container.register(VoiceSettingsPresenter, () => new VoiceSettingsPresenter(Container.get(SettingsFormatter)));
