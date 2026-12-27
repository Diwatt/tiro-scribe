/**
 * Analysis follow-up route – read-only progress of one pending encounter; param: id.
 */

import { observer } from '@legendapp/state/react';
import { useLocalSearchParams } from 'expo-router';
import type React from 'react';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Text } from '@/Components/Kit';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { AnalysisScreen } from '@/Screen/Encounter/Detail/AnalysisScreen';
import { EncounterAnalysisState } from '@/State/EncounterAnalysisState';
import { PaperInk } from '@/theme/PaperInk';

const EncounterAnalysisRoute = observer(function EncounterAnalysisRoute(): React.JSX.Element {
    const { id } = useLocalSearchParams<{ id?: string }>();
    const state = Container.get(EncounterAnalysisState);
    const snapshot = state.snapshot$.get();

    useEffect(() => {
        if (id === undefined) {
            return;
        }
        void state.load(id);

        return () => state.dispose();
    }, [id, state]);

    if (snapshot.isLoading) {
        return (
            <View style={STYLES.centered}>
                <ActivityIndicator size="large" color={PaperInk.PROGRESS} />
            </View>
        );
    }

    if (snapshot.error !== null) {
        return (
            <View style={STYLES.centered}>
                <Text style={STYLES.failure}>{snapshot.error}</Text>
            </View>
        );
    }

    return (
        <AnalysisScreen
            encounterLabel={snapshot.encounterLabel}
            stages={snapshot.stages}
            status={snapshot.status}
            onBack={() => Container.get(AppRouter).back()}
        />
    );
});

export default EncounterAnalysisRoute;

const STYLES = StyleSheet.create({
    centered: { alignItems: 'center', backgroundColor: PaperInk.PAPER, flex: 1, justifyContent: 'center' },
    failure: { color: PaperInk.DANGER_INK, fontSize: 13, marginHorizontal: 24, textAlign: 'center' },
});
