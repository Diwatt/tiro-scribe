import { observer } from '@legendapp/state/react';
import type React from 'react';
import { useEffect } from 'react';
import { Container } from '@/Core/Container';
import { VoiceStepLayout } from '@/Screen/Onboarding/VoiceStepLayout';
import { OnboardingState } from '@/ViewModel/Onboarding/OnboardingState';
import { NotificationPermissionCard } from './NotificationPermissionCard';

interface Props {
    step: number;
    total: number;
}

/** Onboarding voice step bound to VoiceCalibrationState (permission, speaker model download, calibration). */
export const VoiceStepScreen = observer(function VoiceStepScreen({ step, total }: Props): React.JSX.Element {
    const onboarding = Container.get(OnboardingState);
    const voice = onboarding.voice;
    const notificationPermission = onboarding.notificationPermission;
    const status = voice.getCalibrationStatus();
    useEffect(() => {
        voice.startMicrophoneRouteWatch();

        return () => voice.stopMicrophoneRouteWatch();
    }, [voice]);
    // the notification card waits for the microphone answer and steps aside
    // while the microphone flow is active - the system dialog would sit over
    // the recording
    const isNotificationCardVisible =
        notificationPermission.isEligible &&
        !notificationPermission.hasAnswered$.get() &&
        !voice.isMicrophoneFlowActive();

    return (
        <VoiceStepLayout
            step={step}
            total={total}
            status={status}
            isMicrophoneOnBluetooth={voice.isMicrophoneOnBluetooth()}
            error={voice.error$.get()}
            onStart={() => {
                const therapist = onboarding.getPendingTherapist();
                if (voice.isAwaitingFarCapture$.get()) {
                    void voice.captureFarVoice(therapist);
                    return;
                }
                void voice.calibrateVoice(therapist);
            }}
            onGrantPermission={() => voice.requestPermission()}
            onBack={() => onboarding.reset()}
        >
            {isNotificationCardVisible ? (
                <NotificationPermissionCard
                    isBusy={notificationPermission.isBusy$.get()}
                    onRequest={() => {
                        void notificationPermission.request();
                    }}
                    onDecline={() => notificationPermission.decline()}
                />
            ) : null}
        </VoiceStepLayout>
    );
});
