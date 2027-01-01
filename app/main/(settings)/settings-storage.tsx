import { observer } from '@legendapp/state/react';
import { useFocusEffect } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { Container } from '@/Core/Container';
import { StorageScreen } from '@/Screen/Settings/StorageScreen';
import { ModelCatalogState } from '@/ViewModel/ModelCatalog/ModelCatalogState';
import { SettingsState } from '@/ViewModel/Settings/SettingsState';

/** Settings storage route: the disk footprint split by holder and the installed models from the models page data. */
export const SettingsStorageRoute = observer(function SettingsStorageRoute(): React.JSX.Element {
    const settings = Container.get(SettingsState);
    const modelsState = Container.get(ModelCatalogState);
    const view = settings.storageView$.get();

    useFocusEffect(
        useCallback(() => {
            void modelsState.load();
        }, [modelsState]),
    );

    return (
        <StorageScreen
            totalLabel={view.totalLabel}
            shares={view.shares}
            models={modelsState.storageRows$.get()}
            onBack={() => settings.goBack()}
        />
    );
});

export default SettingsStorageRoute;
