import { observer } from '@legendapp/state/react';
import { useRouter } from 'expo-router';
import type React from 'react';
import { Container } from '@/Core/Container';
import { StoragePageScreen } from '@/Screen/Setting/StoragePageScreen';
import { SettingsState } from '@/State/SettingsState';

/** Settings storage route: the disk footprint split by holder. The per-model rows need a
 * local model catalog that does not exist yet, so they stay blank. */
export const SettingsStorageRoute = observer(function SettingsStorageRoute(): React.JSX.Element {
    const router = useRouter();
    const settings = Container.get(SettingsState);

    return (
        <StoragePageScreen
            totalLabel={settings.storageValue.get()}
            shares={settings.storageShares.get()}
            language={settings.languageLabel.get()}
            transcriptionModel=""
            transcriptionSize=""
            summaryModel=""
            summarySize=""
            voiceModels=""
            voiceSize=""
            onBack={() => router.back()}
        />
    );
});

export default SettingsStorageRoute;
