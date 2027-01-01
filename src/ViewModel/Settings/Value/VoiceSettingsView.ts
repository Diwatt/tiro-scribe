import type { CalibrationStatus } from '@/ViewModel/Onboarding/Value/CalibrationStatus';

/** The voice settings page's view: the calibration status, the speaker model
 * download progress and the microphone hints. */
export class VoiceSettingsView {
    public constructor(
        public readonly status: CalibrationStatus,
        public readonly speakerModelProgressLabel: string,
        public readonly speakerModelProgressRatio: number,
        public readonly isDone: boolean,
        public readonly isMicrophoneOnBluetooth: boolean,
        public readonly error: string | undefined,
    ) {}
}
