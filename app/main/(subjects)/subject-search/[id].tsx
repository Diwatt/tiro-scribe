import { observer } from '@legendapp/state/react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { Container } from '@/Core/Container';
import { ScreenLoadFrame } from '@/Screen/ScreenLoadFrame';
import { SubjectSearchScreen } from '@/Screen/SubjectSearch/SubjectSearchScreen';
import { SubjectSearchState } from '@/ViewModel/SubjectSearch/SubjectSearchState';

/**
 * Subject search route – ask about a subject's sessions; param: id.
 */
function SubjectSearchRoute(): React.JSX.Element {
    const { id } = useLocalSearchParams<{ id?: string }>();
    const state = Container.get(SubjectSearchState);
    const load = state.view$.get();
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

    return (
        <ScreenLoadFrame
            load={load}
            onRetry={() => void state.retry()}
            onBack={() => state.goBack()}
        >
            {(screen) => (
                <SubjectSearchScreen
                    reading={screen.content}
                    question={question}
                    isPassagesExpanded={isPassagesExpanded}
                    preparation={screen.preparation}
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
            )}
        </ScreenLoadFrame>
    );
}

export default observer(SubjectSearchRoute);
