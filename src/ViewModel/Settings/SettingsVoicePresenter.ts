import { Container } from '@/Core/Container';
import type { CalibrationStatus } from '@/ViewModel/Onboarding/CalibrationStatus';
import { SettingsFormatter } from '@/ViewModel/Settings/SettingsFormatter';
import { SettingsVoiceView } from './Value/SettingsVoiceView';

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
    ): SettingsVoiceView {
        return new SettingsVoiceView(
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
