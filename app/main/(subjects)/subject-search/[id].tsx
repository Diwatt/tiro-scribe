import { observer } from '@legendapp/state/react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Container } from '@/Core/Container';
import { SubjectSearchScreen } from '@/Screen/SubjectSearch/SubjectSearchScreen';
import { SubjectSearchState } from '@/State/SubjectSearch/SubjectSearchState';
import { PaperInk } from '@/theme/PaperInk';

/**
 * Subject search route – ask about a subject's sessions; param: id.
 */
function SubjectSearchRoute(): React.JSX.Element {
    const { id } = useLocalSearchParams<{ id?: string }>();
    const state = Container.get(SubjectSearchState);
    const snapshot = state.snapshot$.get();
    const question = state.question$.get();
    const isPassagesExpanded = state.isPassagesExpanded$.get();

    useFocusEffect(
        useCallback(() => {
            if (id !== undefined) {
                void state.load(id);
            }

            return () => {
                void state.dispose();
            };
        }, [id, state]),
    );

    if (snapshot.isLoading || snapshot.reading === null) {
        return (
            <View style={STYLES.centered}>
                <ActivityIndicator size="large" color={PaperInk.PROGRESS} />
            </View>
        );
    }

    return (
        <SubjectSearchScreen
            reading={snapshot.reading}
            question={question}
            isPassagesExpanded={isPassagesExpanded}
            preparation={snapshot.preparation}
            onQuestionChange={(text) => state.setQuestion(text)}
            onAsk={() => void state.ask(question)}
            onPickExample={(example) => {
                state.setQuestion(example);
                void state.ask(example);
            }}
            onBack={() => state.goBack()}
            onToggleExpanded={() => state.togglePassages()}
            onOpenPassage={(passage) => state.openEncounterAt(passage.encounterId, passage.startMs)}
            onOpenEvolution={() => void state.openEvolution()}
            onOpenEncounterPassages={(encounterId) => void state.showEncounterPassages(encounterId)}
            onRetry={() => void state.retry()}
        />
    );
}

export default observer(SubjectSearchRoute);

const STYLES = StyleSheet.create({
    centered: { alignItems: 'center', backgroundColor: PaperInk.PAPER, flex: 1, justifyContent: 'center' },
});
