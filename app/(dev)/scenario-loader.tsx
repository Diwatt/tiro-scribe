/**
 * Scenario pack loader route (scenario builds only): metro.config.js blocks
 * this file and src/Scenario when EXPO_PUBLIC_SCENARIO_MODE is not '1'.
 */

import { observer } from '@legendapp/state/react';
import { useFocusEffect } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { ScenarioLoaderScreen } from '@/Scenario/Screen/ScenarioLoaderScreen';
import { ScreenLoadFrame } from '@/Screen/ScreenLoadFrame';
import { ScenarioState } from '@/ViewModel/Scenario/ScenarioState';

function ScenarioLoaderRoute(): React.JSX.Element {
    const appRouter = Container.get(AppRouter);
    const state = Container.get(ScenarioState);
    const load = state.view$.get();

    useFocusEffect(
        useCallback(() => {
            void state.load();

            return () => {
                void state.dispose();
            };
        }, [state]),
    );

    return (
        <ScreenLoadFrame load={load} onRetry={() => void state.load()} onBack={() => appRouter.back()}>
            {(view) => (
                <ScenarioLoaderScreen
                    view={view}
                    onReload={() => void state.load()}
                    onIngestGuest={(guestId) => void state.ingestGuest(guestId)}
                    onIngestAll={() => void state.ingestAll()}
                    onTogglePause={() => void state.togglePause()}
                    onEnrollTherapist={() => void state.enrollTherapist()}
                    onResetData={() => void state.resetData()}
                    onBack={() => appRouter.back()}
                />
            )}
        </ScreenLoadFrame>
    );
}

export default observer(ScenarioLoaderRoute);
