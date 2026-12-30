import { observer } from '@legendapp/state/react';
import { useFocusEffect } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { Container } from '@/Core/Container';
import { StoragePageScreen } from '@/Screen/Settings/StoragePageScreen';
import { ModelsScreenState } from '@/ViewModel/Models/ModelsScreenState';
import { SettingsState } from '@/ViewModel/Settings/SettingsState';

/** Settings storage route: the disk footprint split by holder and the installed models from the models page data. */
export const SettingsStorageRoute = observer(function SettingsStorageRoute(): React.JSX.Element {
    const settings = Container.get(SettingsState);
    const modelsState = Container.get(ModelsScreenState);
    const view = settings.storageView$.get();

    useFocusEffect(
        useCallback(() => {
            void modelsState.load();
        }, [modelsState]),
    );

    return (
        <StoragePageScreen
            totalLabel={view.totalLabel}
            shares={view.shares}
            models={modelsState.storageRows$.get()}
            onBack={() => settings.goBack()}
        />
    );
});

export default SettingsStorageRoute;
