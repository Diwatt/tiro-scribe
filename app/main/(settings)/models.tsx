/**
 * Models route – per-capability download progress, real sizes and retry.
 */

import { observer } from '@legendapp/state/react';
import { useFocusEffect } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { View } from 'react-native';
import { WifiRequiredModal } from '@/Components';
import { Container } from '@/Core/Container';
import { ModelCatalogScreen } from '@/Screen/ModelCatalogScreen';
import { ModelCatalogState } from '@/ViewModel/ModelCatalog/ModelCatalogState';

const ModelsRoute = observer(function ModelsRoute(): React.JSX.Element {
    const state = Container.get(ModelCatalogState);
    const view = state.view$.get();

    useFocusEffect(
        useCallback(() => {
            void state.load();
        }, [state]),
    );

    return (
        <View style={{ flex: 1 }}>
            <ModelCatalogScreen
                rows={view.rows}
                wifiLabel={view.wifiLabel}
                error={view.errorLabel}
                onRetry={(key) => void state.retry(key)}
                onRetryAll={() => void state.retry()}
                onBack={() => state.goBack()}
            />
            <WifiRequiredModal
                visible={state.isWifiModalVisible$.get()}
                downloadSizeMB={state.downloadSizeMB$.get()}
                isUnknownConnection={state.isUnknownConnection$.get()}
                onOpenWifiSettings={() => void state.openWifiSettings()}
                onDownloadAnyway={() => void state.downloadAnyway()}
                onClose={() => state.closeWifiModal()}
            />
        </View>
    );
});

export default ModelsRoute;
