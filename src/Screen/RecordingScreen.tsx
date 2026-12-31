import { observer } from '@legendapp/state/react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { Container } from '@/Core/Container';
import { RecordingScreenState } from '@/ViewModel/Encounter/Recording/RecordingScreenState';
import { RecordingLayout } from './Encounter/Recording/RecordingLayout';

export const RecordingScreen = observer((): React.JSX.Element => {
    const { autoStart: autoStartParam, patientId: patientIdParam } = useLocalSearchParams<{
        autoStart?: string;
        patientId?: string;
    }>();
    const state = Container.get(RecordingScreenState);

    useEffect(() => {
        void state.prepare(autoStartParam, patientIdParam);
    }, [autoStartParam, patientIdParam, state]);

    useFocusEffect(
        useCallback(() => {
            return () => {
                void state.closeIfSessionOpen();
            };
        }, [state]),
    );

    return (
        <RecordingLayout
            elapsed={state.elapsed$.get()}
            startedAt={state.startedAt$.get()}
            isPaused={state.isPaused$.get()}
            voiceLevel={state.voiceLevel$.get()}
            voiceMotion={state.voiceMotion}
            error={state.error$.get()}
            onTogglePause={() => void state.togglePause()}
            onOpenSettings={() => void state.openDeviceSettings()}
            onStop={() => void state.stop()}
        />
    );
});
