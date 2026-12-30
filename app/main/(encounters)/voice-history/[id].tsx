import { observer } from '@legendapp/state/react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { Container } from '@/Core/Container';
import { ScreenLoadFrame } from '@/Screen/ScreenLoadFrame';
import { VoiceHistoryScreen } from '@/Screen/Voice/VoiceHistoryScreen';
import { VoiceHistoryState } from '@/ViewModel/Voice/History/VoiceHistoryState';

/**
 * Voice history route – one patient's voice over their encounters; params: id, encounterId.
 */
function VoiceHistoryRoute(): React.JSX.Element {
    const { id, encounterId } = useLocalSearchParams<{ id?: string; encounterId?: string }>();
    const state = Container.get(VoiceHistoryState);
    const load = state.view$.get();
    const selectedKind = state.selectedKind$.get();

    useFocusEffect(
        useCallback(() => {
            if (id !== undefined) {
                void state.load(id, encounterId);
            }
        }, [id, encounterId, state]),
    );

    return (
        <ScreenLoadFrame
            load={load}
            onRetry={() => void state.retry()}
            onBack={() => state.goBack()}
        >
            {(view) => (
                <VoiceHistoryScreen
                    view={view}
                    selectedKind={selectedKind}
                    onSelectKind={(kind) => state.select(kind)}
                    onOpenEncounter={(encounterUuid) => state.openEncounter(encounterUuid)}
                    onBack={() => state.goBack()}
                />
            )}
        </ScreenLoadFrame>
    );
}

export default observer(VoiceHistoryRoute);
