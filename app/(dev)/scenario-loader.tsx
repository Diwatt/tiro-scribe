/**
 * Scenario pack loader route (scenario builds only): metro.config.js blocks
 * this file and src/Scenario when EXPO_PUBLIC_SCENARIO_MODE is not '1'.
 */

import { observer } from '@legendapp/state/react';
import { useFocusEffect } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { ScenarioLoaderScreen } from '@/Scenario/Screen/ScenarioLoaderScreen';
import { ScenarioState } from '@/ViewModel/Scenario/ScenarioState';
import { PaperInk } from '@/theme/PaperInk';

function ScenarioLoaderRoute(): React.JSX.Element {
    const appRouter = Container.get(AppRouter);
    const state = Container.get(ScenarioState);
    const view = state.scenario$.get();

    useFocusEffect(
        useCallback(() => {
            void state.load();

            return () => {
                void state.dispose();
            };
        }, [state]),
    );

    if (view.view === null) {
        return (
            <View style={STYLES.centered}>
                <ActivityIndicator size="large" color={PaperInk.PROGRESS} />
            </View>
        );
    }

    return (
        <ScenarioLoaderScreen
            view={view.view}
            onReload={() => void state.load()}
            onIngestGuest={(guestId) => void state.ingestGuest(guestId)}
            onIngestAll={() => void state.ingestAll()}
            onTogglePause={() => void state.togglePause()}
            onEnrollTherapist={() => void state.enrollTherapist()}
            onResetData={() => void state.resetData()}
            onBack={() => appRouter.back()}
        />
    );
}

export default observer(ScenarioLoaderRoute);

const STYLES = StyleSheet.create({
    centered: { alignItems: 'center', backgroundColor: PaperInk.PAPER, flex: 1, justifyContent: 'center' },
});
