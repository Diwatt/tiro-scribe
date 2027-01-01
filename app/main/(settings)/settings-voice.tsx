import { observer } from '@legendapp/state/react';
import { useFocusEffect } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { Container } from '@/Core/Container';
import { VoiceScreen } from '@/Screen/Settings/VoiceScreen';
import { VoiceSettingsState } from '@/ViewModel/Settings/VoiceSettingsState';

/** Settings voice route: dumb view over the recalibration flow state. */
export const VoiceSettingsRoute = observer(function VoiceSettingsRoute(): React.JSX.Element {
    const voiceSettings = Container.get(VoiceSettingsState);
    const view = voiceSettings.view$.get();

    useFocusEffect(
        useCallback(() => {
            void voiceSettings.prepare();
            voiceSettings.startMicrophoneRouteWatch();

            return () => voiceSettings.stopMicrophoneRouteWatch();
        }, [voiceSettings]),
    );

    return (
        <VoiceScreen
            status={view.status}
            speakerModelProgressLabel={view.speakerModelProgressLabel}
            speakerModelProgressRatio={view.speakerModelProgressRatio}
            isDone={view.isDone}
            isMicrophoneOnBluetooth={view.isMicrophoneOnBluetooth}
            error={view.error}
            onStart={() => void voiceSettings.start()}
            onGrantPermission={() => void voiceSettings.requestPermission()}
            onBack={() => voiceSettings.goBack()}
        />
    );
});

export default VoiceSettingsRoute;
