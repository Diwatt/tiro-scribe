import { observer } from '@legendapp/state/react';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Container } from '@/Core/Container';
import { useLocalization } from '@/Localization';
import { LoadFailureScreen } from '@/Screen/LoadFailureScreen';
import { VoiceHistoryScreen } from '@/Screen/Voice/VoiceHistoryScreen';
import { VoiceHistoryState } from '@/State/Voice/VoiceHistoryState';
import { PaperInk } from '@/theme/PaperInk';

/**
 * Voice history route – one patient's voice over their encounters; params: id, encounterId.
 */
function VoiceHistoryRoute(): React.JSX.Element {
    const router = useRouter();
    const { LL } = useLocalization();
    const { id, encounterId } = useLocalSearchParams<{ id?: string; encounterId?: string }>();
    const state = Container.get(VoiceHistoryState);
    const snapshot = state.snapshot$.get();
    const selectedKind = state.selectedKind$.get();

    useFocusEffect(
        useCallback(() => {
            if (id !== undefined) {
                void state.load(id, encounterId);
            }
        }, [id, encounterId, state]),
    );

    if (snapshot.isLoading) {
        return (
            <View style={STYLES.centered}>
                <ActivityIndicator size="large" color={PaperInk.PROGRESS} />
            </View>
        );
    }

    if (snapshot.error !== null || snapshot.view === null) {
        return (
            <LoadFailureScreen
                message={LL.voiceHistory.loadFailed()}
                onRetry={() => {
                    if (id !== undefined) {
                        void state.load(id, encounterId);
                    }
                }}
                onBack={() => router.back()}
            />
        );
    }

    return (
        <VoiceHistoryScreen
            view={snapshot.view}
            selectedKind={selectedKind}
            onSelectKind={(kind) => state.select(kind)}
            onOpenEncounter={(encounterUuid) => router.push(`/main/encounter/${encounterUuid}`)}
            onBack={() => router.back()}
        />
    );
}

export default observer(VoiceHistoryRoute);

const STYLES = StyleSheet.create({
    centered: { alignItems: 'center', backgroundColor: PaperInk.PAPER, flex: 1, justifyContent: 'center' },
});
