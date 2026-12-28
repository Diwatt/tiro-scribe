/**
 * Models route – per-capability download progress, real sizes and retry.
 */

import { observer } from '@legendapp/state/react';
import { useFocusEffect } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { View } from 'react-native';
import { WifiRequiredModal } from '@/Components';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { ModelsFormatter } from '@/ViewData';
import { ModelsScreen } from '@/Screen/ModelsScreen';
import { ModelsScreenState } from '@/State/Models/ModelsScreenState';

const ModelsRoute = observer(function ModelsRoute(): React.JSX.Element {
    const state = Container.get(ModelsScreenState);
    const display = Container.get(ModelsFormatter);
    const downloads = state.getDownloads();

    useFocusEffect(
        useCallback(() => {
            void state.load();
        }, [state]),
    );

    return (
        <View style={{ flex: 1 }}>
            <ModelsScreen
                rows={display.getRowsOf(downloads)}
                wifiLabel={display.getWifiLabelOf(downloads)}
                error={state.error.get()}
                onRetry={(key) => void state.retry(key)}
                onRetryAll={() => void state.retry()}
                onBack={() => Container.get(AppRouter).back()}
            />
            <WifiRequiredModal
                visible={state.isWifiModalVisible.get()}
                downloadSizeMB={state.downloadSizeMB.get()}
                isUnknownConnection={state.isUnknownConnection.get()}
                onOpenWifiSettings={() => void state.openWifiSettings()}
                onDownloadAnyway={() => void state.downloadAnyway()}
                onClose={() => state.closeWifiModal()}
            />
        </View>
    );
});

export default ModelsRoute;
