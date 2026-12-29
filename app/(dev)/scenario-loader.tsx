/**
 * Scenario pack loader route (scenario builds only): metro.config.js blocks
 * this file and src/Scenario when EXPO_PUBLIC_SCENARIO_MODE is not '1'.
 */

import { observer } from '@legendapp/state/react';
import { useFocusEffect, useRouter } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Container } from '@/Core/Container';
import { ScenarioLoaderScreen } from '@/Screen/Scenario/ScenarioLoaderScreen';
import { ScenarioState } from '@/State/Scenario/ScenarioState';
import { PaperInk } from '@/theme/PaperInk';

function ScenarioLoaderRoute(): React.JSX.Element {
    const router = useRouter();
    const state = Container.get(ScenarioState);
    const snapshot = state.snapshot$.get();

    useFocusEffect(
        useCallback(() => {
            void state.load();

            return () => {
                void state.dispose();
            };
        }, [state]),
    );

    if (snapshot.view === null) {
        return (
            <View style={STYLES.centered}>
                <ActivityIndicator size="large" color={PaperInk.PROGRESS} />
            </View>
        );
    }

    return (
        <ScenarioLoaderScreen
            view={snapshot.view}
            onReload={() => void state.load()}
            onIngestGuest={(guestId) => void state.ingestGuest(guestId)}
            onIngestAll={() => void state.ingestAll()}
            onTogglePause={() => void state.togglePause()}
            onEnrollTherapist={() => void state.enrollTherapist()}
            onBack={() => router.back()}
        />
    );
}

export default observer(ScenarioLoaderRoute);

const STYLES = StyleSheet.create({
    centered: { alignItems: 'center', backgroundColor: PaperInk.PAPER, flex: 1, justifyContent: 'center' },
});
