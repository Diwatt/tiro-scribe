import { observer } from '@legendapp/state/react';
import { useFocusEffect } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { Container } from '@/Core/Container';
import { VoicePageScreen } from '@/Screen/Settings/VoicePageScreen';
import { SettingsVoiceState } from '@/ViewModel/Settings/SettingsVoiceState';

/** Settings voice route: dumb view over the recalibration flow state. */
export const SettingsVoiceRoute = observer(function SettingsVoiceRoute(): React.JSX.Element {
    const settingsVoice = Container.get(SettingsVoiceState);
    const view = settingsVoice.view$.get();

    useFocusEffect(
        useCallback(() => {
            void settingsVoice.prepare();
            settingsVoice.startMicrophoneRouteWatch();

            return () => settingsVoice.stopMicrophoneRouteWatch();
        }, [settingsVoice]),
    );

    return (
        <VoicePageScreen
            status={view.status}
            speakerModelProgressLabel={view.speakerModelProgressLabel}
            speakerModelProgressRatio={view.speakerModelProgressRatio}
            isDone={view.isDone}
            isMicrophoneOnBluetooth={view.isMicrophoneOnBluetooth}
            error={view.error}
            onStart={() => void settingsVoice.start()}
            onGrantPermission={() => void settingsVoice.requestPermission()}
            onBack={() => settingsVoice.goBack()}
        />
    );
});

export default SettingsVoiceRoute;
