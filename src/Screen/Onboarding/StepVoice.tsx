import { observer } from '@legendapp/state/react';
import type React from 'react';
import { Container } from '@/Core/Container';
import { CalibrationStatus } from '@/Screen/Display';
import { VoiceStepScreen } from '@/Screen/Start/VoiceStepScreen';
import { OnboardingState } from '@/State/Onboarding/OnboardingState';
import { NotificationPermissionCard } from './NotificationPermissionCard';

interface Props {
    step: number;
    total: number;
}

/** Onboarding voice step bound to VoiceState (permission, speaker model download, calibration). */
export const StepVoice = observer(function StepVoice({ step, total }: Props): React.JSX.Element {
    const onboarding = Container.get(OnboardingState);
    const voice = onboarding.voice;
    const notificationPermission = onboarding.notificationPermission;
    const phase = voice.calibrationPhase.get();
    const isBusy = voice.isBusy.get();
    const status = voice.isSpeakerModelDownloading.get()
        ? CalibrationStatus.Downloading
        : !voice.hasPermission.get()
          ? CalibrationStatus.NeedsPermission
          : isBusy && phase === 'recording'
            ? CalibrationStatus.Recording
            : isBusy
              ? CalibrationStatus.Processing
              : CalibrationStatus.Ready;
    // the notification card waits for the microphone answer and steps aside
    // while the calibration runs - the system dialog would sit over the recording
    const isNotificationCardVisible =
        notificationPermission.isEligible &&
        !notificationPermission.hasAnswered.get() &&
        status !== CalibrationStatus.NeedsPermission &&
        status !== CalibrationStatus.Recording &&
        status !== CalibrationStatus.Processing;

    return (
        <VoiceStepScreen
            step={step}
            total={total}
            status={status}
            error={voice.error.get()}
            onStart={() => voice.calibrateVoice()}
            onGrantPermission={() => voice.requestPermission()}
            onBack={() => onboarding.reset()}
        >
            {isNotificationCardVisible ? (
                <NotificationPermissionCard
                    isBusy={notificationPermission.isBusy.get()}
                    onRequest={() => {
                        void notificationPermission.request();
                    }}
                    onDecline={() => notificationPermission.decline()}
                />
            ) : null}
        </VoiceStepScreen>
    );
});
