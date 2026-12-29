import { observer } from '@legendapp/state/react';
import Constants from 'expo-constants';
import { useFocusEffect, useRouter } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { Container } from '@/Core/Container';
import { SettingsFormatter } from '@/ViewData';
import { SettingsState } from '@/State/Settings/SettingsState';
import { SettingsHomeScreen } from './Setting/SettingsHomeScreen';

/** Settings tab, read from the device on every focus. Tapping "About" five times opens the developer console. */
export const SettingsScreen = observer(function SettingsScreen(): React.JSX.Element {
    const router = useRouter();
    const settings = Container.get(SettingsState);
    const settingsFormatter = Container.get(SettingsFormatter);
    const processingTiming = settings.processingTiming.get();
    const isScenarioEnabled = process.env.EXPO_PUBLIC_SCENARIO_MODE === '1';

    useFocusEffect(
        useCallback(() => {
            void settings.load();
        }, [settings]),
    );

    return (
        <SettingsHomeScreen
            initials={settings.initials.get()}
            profileDetail={settings.profileDetail.get()}
            securityValue={settings.securityValue.get()}
            storageValue={settings.storageValue.get()}
            processingValue={processingTiming === null ? '' : settingsFormatter.getProcessingLabel(processingTiming)}
            version={Constants.expoConfig?.version ?? ''}
            onProfile={() => router.push('/main/settings-profile')}
            onSecurity={() => router.push('/main/settings-security')}
            onStorage={() => router.push('/main/settings-storage')}
            onProcessing={() => router.push('/main/settings-processing')}
            onVoice={() => router.push('/main/settings-voice')}
            onScenario={isScenarioEnabled ? () => router.push('/scenario-loader') : undefined}
        />
    );
});
