import { observer } from '@legendapp/state/react';
import { useFocusEffect, useRouter } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { Container } from '@/Core/Container';
import { StoragePageScreen } from '@/Screen/Setting/StoragePageScreen';
import { ModelsScreenState } from '@/State/Models/ModelsScreenState';
import { SettingsState } from '@/State/Settings/SettingsState';

/** Settings storage route: the disk footprint split by holder and the installed models from the models page data. */
export const SettingsStorageRoute = observer(function SettingsStorageRoute(): React.JSX.Element {
    const router = useRouter();
    const settings = Container.get(SettingsState);
    const modelsState = Container.get(ModelsScreenState);

    useFocusEffect(
        useCallback(() => {
            void modelsState.load();
        }, [modelsState]),
    );

    return (
        <StoragePageScreen
            totalLabel={settings.storageValue.get()}
            shares={settings.storageShares.get()}
            models={modelsState.getStorageRows()}
            onBack={() => router.back()}
        />
    );
});

export default SettingsStorageRoute;
