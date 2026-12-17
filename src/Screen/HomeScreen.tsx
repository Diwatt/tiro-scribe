import { observer } from '@legendapp/state/react';
import type React from 'react';
import { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import { WifiRequiredModal } from '@/Components';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { useLocalization } from '@/Localization';
import { EncounterScreenDisplay, QueueDisplay } from '@/Screen/Display';
import { HomeState } from '@/State/HomeState';
import { QueueState } from '@/State/QueueState';
import { EncountersHomeScreen } from './Encounter/Home/EncountersHomeScreen';

export const Home = observer((): React.JSX.Element => {
    const { LL, locale } = useLocalization();
    const homeState = Container.get(HomeState);
    const queueSnapshot = Container.get(QueueState).snapshot$.get();
    const queueDisplay = Container.get(QueueDisplay);
    const availableDiskBytes = homeState.availableDiskBytes.get();
    const modelDownloadProgress = homeState.downloadProgress.get();
    const isDownloading = modelDownloadProgress.isDownloading$.get();
    const currentCapability = modelDownloadProgress.currentCapability$.get();
    const currentCapabilityProgress = modelDownloadProgress.currentCapabilityProgress$.get();
    const setupModalVisible = homeState.setupModalVisible.get();
    const setupBannerVisible = homeState.setupBannerVisible.get();
    const isUnknownConnection = homeState.isUnknownConnection.get();
    const downloadSizeMB = homeState.downloadSizeMB.get();
    const dateLabel = useMemo(
        () => new Date().toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' }),
        [locale],
    );

    useEffect(() => {
        homeState.ensureSetupComplete();
    }, [homeState]);

    return (
        <View style={{ flex: 1 }}>
            <EncountersHomeScreen
                dateLabel={dateLabel}
                recent={homeState.recentEncounters.get()}
                runningPercent={queueSnapshot.running?.progress.getPercent()}
                runningDetail={
                    queueSnapshot.running === null ? undefined : queueDisplay.getRunningDetailOf(queueSnapshot.running)
                }
                nbWaitingEncounters={queueSnapshot.waiting.length}
                freeSpace={
                    availableDiskBytes === null
                        ? undefined
                        : Container.get(EncounterScreenDisplay).getFreeSpaceOf(availableDiskBytes)
                }
                onOpenQueue={() => homeState.openQueue()}
                onOpenEncounter={(id) => Container.get(AppRouter).push(`/main/encounter/${id}`)}
                isSetupNeeded={setupBannerVisible && !isDownloading}
                downloadLabel={
                    isDownloading && currentCapability ? LL.download.downloading({ capability: currentCapability }) : undefined
                }
                downloadProgress={currentCapabilityProgress / 100}
                isRecordDisabled={isDownloading}
                onRecord={() => homeState.navigateToRecording(true)}
                onSetup={() => homeState.presentSetupModal()}
            />
            <WifiRequiredModal
                visible={setupModalVisible}
                downloadSizeMB={downloadSizeMB}
                isUnknownConnection={isUnknownConnection}
                onOpenWifiSettings={() => homeState.openWifiSettings()}
                onDownloadAnyway={() => homeState.proceedWithCellularDownload()}
                onClose={() => homeState.closeSetupModal()}
            />
        </View>
    );
});
