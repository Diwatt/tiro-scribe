import { observer } from '@legendapp/state/react';
import { useFocusEffect, useRouter } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { Container } from '@/Core/Container';
import { SettingsFormatter } from '@/ViewData';
import { VoicePageScreen } from '@/Screen/Setting/VoicePageScreen';
import { VoiceState } from '@/State/Onboarding/VoiceState';
import { SettingsVoiceState } from '@/State/Settings/SettingsVoiceState';

/** Settings voice route: dumb view over the recalibration flow state. */
export const SettingsVoiceRoute = observer(function SettingsVoiceRoute(): React.JSX.Element {
    const router = useRouter();
    const settingsFormatter = Container.get(SettingsFormatter);
    const settingsVoice = Container.get(SettingsVoiceState);
    const voice = Container.get(VoiceState);
    const status = voice.getCalibrationStatus();

    useFocusEffect(
        useCallback(() => {
            void settingsVoice.prepare();
            voice.startMicrophoneRouteWatch();

            return () => voice.stopMicrophoneRouteWatch();
        }, [settingsVoice, voice]),
    );

    return (
        <VoicePageScreen
            status={status}
            speakerModelProgress={voice.speakerModelProgress.get()}
            speakerModelProgressRatio={settingsFormatter.getProgressRatioOf(voice.speakerModelProgress.get())}
            isDone={voice.isCalibrated.get()}
            isMicrophoneOnBluetooth={voice.isMicrophoneOnBluetooth()}
            error={voice.error.get()}
            onStart={() => {
                if (voice.isAwaitingFarCapture.get()) {
                    void settingsVoice.captureFarVoice();
                    return;
                }
                void settingsVoice.recalibrate();
            }}
            onGrantPermission={() => {
                void voice.requestPermission();
            }}
            onBack={() => router.back()}
        />
    );
});

export default SettingsVoiceRoute;
