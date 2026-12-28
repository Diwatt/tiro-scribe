import { observer } from '@legendapp/state/react';
import { useFocusEffect } from 'expo-router';
import type React from 'react';
import { useCallback, useEffect, useMemo } from 'react';
import { View } from 'react-native';
import { WifiRequiredModal } from '@/Components';
import { Container } from '@/Core/Container';
import { useLocalization } from '@/Localization';
import { HomeState } from '@/State/Home/HomeState';
import { QueueState } from '@/State/Queue/QueueState';
import { EncounterScreenFormatter, HomeFormatter, QueueFormatter } from '@/ViewData';
import { EncountersHomeScreen } from './Encounter/Home/EncountersHomeScreen';

export const Home = observer((): React.JSX.Element => {
    const { locale } = useLocalization();
    const homeState = Container.get(HomeState);
    const queueSnapshot = Container.get(QueueState).snapshot$.get();
    const queueFormatter = Container.get(QueueFormatter);
    const homeFormatter = Container.get(HomeFormatter);
    const availableDiskBytes = homeState.availableDiskBytes.get();
    const setupModalVisible = homeState.setupModalVisible.get();
    const isUnknownConnection = homeState.isUnknownConnection.get();
    const downloadSizeMB = homeState.downloadSizeMB.get();
    const dateLabel = useMemo(
        () => new Date().toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' }),
        [locale],
    );

    useEffect(() => {
        homeState.ensureSetupComplete();
    }, [homeState]);

    useFocusEffect(
        useCallback(() => {
            void homeState.reloadRecentEncounters();
            void homeState.reloadSubjectPrompt();
        }, [homeState]),
    );

    const isCharging = homeState.isCharging.get();
    const runningPercent = queueSnapshot.running?.progress.getPercent() ?? null;
    let runningDetail: string | null = null;
    if (queueSnapshot.running !== null) {
        runningDetail = queueFormatter.getRunningDetailOf(queueSnapshot.running);
    }
    const runningTitle = queueFormatter.getRunningTitleOf(queueSnapshot, isCharging);
    const nbWaitingEncounters = queueSnapshot.waiting.length;
    const recentEncounters = homeState.recentEncounters.get();
    const subjectPrompt = homeState.subjectPrompt.get();
    let freeSpace: string | null = null;
    if (availableDiskBytes !== null) {
        freeSpace = Container.get(EncounterScreenFormatter).getFreeSpaceOf(availableDiskBytes);
    }
    const installSummary = homeState.getInstallSummary();
    const installPanel = homeFormatter.getDownloadPanelOf(installSummary);
    const recordHero = homeFormatter.getRecordHeroOf(installSummary, freeSpace);
    const openEncounter = (id: string): void => {
        const isPending =
            queueSnapshot.running?.encounter.getUuid() === id ||
            queueSnapshot.waiting.some((entry) => entry.encounter.getUuid() === id);
        homeState.openEncounter(id, isPending);
    };

    return (
        <View style={{ flex: 1 }}>
            <EncountersHomeScreen
                dateLabel={dateLabel}
                recent={recentEncounters}
                subjectPrompt={subjectPrompt}
                runningPercent={runningPercent}
                runningTitle={runningTitle}
                runningDetail={runningDetail}
                nbWaitingEncounters={nbWaitingEncounters}
                isCharging={isCharging}
                installPanel={installPanel}
                recordHero={recordHero}
                onOpenQueue={() => homeState.openQueue()}
                onOpenModels={() => homeState.openModels()}
                onOpenEncounter={openEncounter}
                onOpenIdentify={(encounterId) => homeState.openIdentification(encounterId)}
                onSeeAllEncounters={() => homeState.openAllEncounters()}
                onRecord={() => homeState.openPreEncounter()}
                onInstall={() => void homeState.startInstallation()}
                onRetry={() => void homeState.retryInstallation()}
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
