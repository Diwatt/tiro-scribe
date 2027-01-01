import { observer } from '@legendapp/state/react';
import { useFocusEffect } from 'expo-router';
import type React from 'react';
import { useCallback, useEffect } from 'react';
import { View } from 'react-native';
import { WifiRequiredModal } from '@/Components';
import { Container } from '@/Core/Container';
import { ModelInstallState } from '@/ViewModel/ModelCatalog/ModelInstallState';
import { HomeState } from '@/ViewModel/Home/HomeState';
import { HomeLayout } from './Encounter/Home/HomeLayout';

export const HomeScreen = observer((): React.JSX.Element => {
    const homeState = Container.get(HomeState);
    const modelInstall = Container.get(ModelInstallState);
    const view = homeState.view$.get();

    useEffect(() => {
        void homeState.ensureSetupComplete();
    }, [homeState]);

    useFocusEffect(
        useCallback(() => {
            void homeState.refreshFeed();

            return homeState.followPipeline();
        }, [homeState]),
    );

    return (
        <View style={{ flex: 1 }}>
            <HomeLayout
                dateLabel={view.dateLabel}
                recent={view.recent}
                patientCard={view.patientCard}
                queue={view.queue}
                installPanel={view.installPanel}
                recordHero={view.recordHero}
                onOpenRunning={() => homeState.openRunningEncounter()}
                onOpenQueue={() => homeState.openQueue()}
                onOpenModels={() => homeState.openModels()}
                onOpenEncounter={(id) => homeState.openEncounter(id)}
                onOpenIdentify={(encounterId) => homeState.openIdentification(encounterId)}
                onSeeAllEncounters={() => homeState.openAllEncounters()}
                onRecord={() => homeState.openPreEncounter()}
                onInstall={() => void modelInstall.startInstallation()}
                onRetry={() => void modelInstall.retryInstallation()}
            />
            <WifiRequiredModal
                visible={modelInstall.setupModalVisible$.get()}
                downloadSizeMB={modelInstall.downloadSizeMB$.get()}
                isUnknownConnection={modelInstall.isUnknownConnection$.get()}
                onOpenWifiSettings={() => void modelInstall.openWifiSettings()}
                onDownloadAnyway={() => void modelInstall.proceedWithCellularDownload()}
                onClose={() => modelInstall.closeSetupModal()}
            />
        </View>
    );
});
