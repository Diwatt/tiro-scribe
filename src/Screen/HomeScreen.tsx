import { observer } from '@legendapp/state/react';
import { useFocusEffect } from 'expo-router';
import type React from 'react';
import { useCallback, useEffect } from 'react';
import { View } from 'react-native';
import { WifiRequiredModal } from '@/Components';
import { Container } from '@/Core/Container';
import { ModelInstallState } from '@/ViewModel/Models/ModelInstallState';
import { HomeState } from '@/ViewModel/Home/HomeState';
import { EncountersHomeScreen } from './Encounter/Home/EncountersHomeScreen';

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
        }, [homeState]),
    );

    return (
        <View style={{ flex: 1 }}>
            <EncountersHomeScreen
                dateLabel={view.dateLabel}
                recent={view.recent}
                subjectCard={view.subjectCard}
                runningPercent={view.runningPercent}
                runningTitle={view.runningTitle}
                runningDetail={view.runningDetail}
                nbWaitingEncounters={view.nbWaitingEncounters}
                isCharging={view.isCharging}
                installPanel={view.installPanel}
                recordHero={view.recordHero}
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
