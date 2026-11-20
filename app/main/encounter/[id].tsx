/**
 * Encounter detail modal – real fiche for one encounter; param: id.
 */

import { observer } from '@legendapp/state/react';
import { useLocalSearchParams } from 'expo-router';
import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { EncounterDetailScreen } from '@/Screen/Encounter/EncounterDetailScreen';
import { EncounterDetailDisplay, EncounterTab } from '@/Screen/Display';
import { EncounterDetailState } from '@/State/EncounterDetailState';
import type { ExtendedTheme } from '@/theme/AppTheme';

function EncounterDetailRoute(): React.JSX.Element {
    const theme = useTheme<ExtendedTheme>();
    const { id } = useLocalSearchParams<{ id?: string }>();
    const state = Container.get(EncounterDetailState);
    const display = Container.get(EncounterDetailDisplay);
    const snapshot = state.snapshot$.get();
    const [selectedTab, setSelectedTab] = useState<EncounterTab>(EncounterTab.Transcript);
    // Route-level navigation IO (not business logic): trigger the load once per id.
    const loadedIdRef = useRef<string | null>(null);
    useEffect(() => {
        if (id === undefined || loadedIdRef.current === id) {
            return;
        }
        loadedIdRef.current = id;
        void state.load(id);
    }, [id, state]);

    if (snapshot.isLoading) {
        return (
            <View style={[STYLES.centered, { backgroundColor: theme.colors.background }]}>
                <ActivityIndicator size="large" color={theme.colors.primary} />
            </View>
        );
    }

    if (snapshot.error != null) {
        return (
            <View style={[STYLES.centered, { backgroundColor: theme.colors.background }]}>
                <Text variant="bodySmall" style={{ color: theme.colors.error }}>
                    {snapshot.error}
                </Text>
            </View>
        );
    }

    return (
        <EncounterDetailScreen
            patientName={display.patientName()}
            title={snapshot.encounter === null ? '' : display.titleOf(snapshot.encounter.getCreatedAt())}
            duration={display.durationOf(snapshot.encounter?.getTotalDuration() ?? 0)}
            lines={display.linesOf(snapshot.speechTurns)}
            voice={display.neutralVoiceOf(snapshot.encounter?.getTotalDuration() ?? 0)}
            selectedTab={selectedTab}
            onSelectTab={setSelectedTab}
            onBack={() => Container.get(AppRouter).back()}
        />
    );
}

export default observer(EncounterDetailRoute);

const STYLES = StyleSheet.create({
    centered: { alignItems: 'center', flex: 1, justifyContent: 'center' },
});
