import { Container } from '@/Core/Container';
import type { CalibrationStatus } from '@/ViewModel/Onboarding/Value/CalibrationStatus';
import { SettingsFormatter } from '@/ViewModel/Settings/SettingsFormatter';
import { VoiceView } from './Value/VoiceView';

/** SettingsVoicePresenter - the wording of the voice settings page: the
 * speaker model progress label and ratio from the raw percent. */
export class SettingsVoicePresenter {
    public constructor(private readonly settingsFormatter: SettingsFormatter) {}

    public getView(
        status: CalibrationStatus,
        speakerModelProgress: number,
        isDone: boolean,
        isMicrophoneOnBluetooth: boolean,
        error: string | undefined,
    ): VoiceView {
        return new VoiceView(
            status,
            this.settingsFormatter.getPercentLabel(speakerModelProgress),
            this.settingsFormatter.getProgressRatio(speakerModelProgress),
            isDone,
            isMicrophoneOnBluetooth,
            error,
        );
    }
}

Container.register(SettingsVoicePresenter, () => new SettingsVoicePresenter(Container.get(SettingsFormatter)));
