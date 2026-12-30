import { observer } from '@legendapp/state/react';
import Constants from 'expo-constants';
import { useFocusEffect } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { Container } from '@/Core/Container';
import { SettingsState } from '@/ViewModel/Settings/SettingsState';
import { SettingsHomeScreen } from './Settings/SettingsHomeScreen';

/** Settings tab, read from the device on every focus. Tapping "About" five times opens the developer console. */
export const SettingsScreen = observer(function SettingsScreen(): React.JSX.Element {
    const settings = Container.get(SettingsState);
    const view = settings.homeView$.get();

    useFocusEffect(
        useCallback(() => {
            void settings.load();
        }, [settings]),
    );

    return (
        <SettingsHomeScreen
            initials={view.initials}
            profileDetail={view.profileDetail}
            securityValue={view.securityValue}
            storageValue={view.storageValue}
            processingValue={view.processingValue}
            version={Constants.expoConfig?.version ?? ''}
            onProfile={() => settings.openProfile()}
            onSecurity={() => settings.openSecurity()}
            onStorage={() => settings.openStorage()}
            onProcessing={() => settings.openProcessing()}
            onVoice={() => settings.openVoice()}
            onScenario={view.isScenarioEnabled ? () => settings.openScenario() : undefined}
        />
    );
});
