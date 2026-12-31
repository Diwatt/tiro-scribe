import { observer } from '@legendapp/state/react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { RoutePath } from '@/Navigation';
import { DraftScreen } from '@/Screen/Encounter/Note/DraftScreen';
import { ScreenLoadFrame } from '@/Screen/ScreenLoadFrame';
import { DraftState } from '@/ViewModel/Encounter/Note/DraftState';
import { SampleContent } from '@/ViewModel/Preview/SampleContent';

/** Encounter notes route – the therapist's notes of one encounter; param: id. */
function EncounterNoteRoute(): React.JSX.Element {
    const { id } = useLocalSearchParams<{ id?: string }>();
    const state = Container.get(DraftState);
    const sampleContent = Container.get(SampleContent);
    const appRouter = Container.get(AppRouter);
    const load = state.view$.get();
    const text = state.text$.get();
    useFocusEffect(
        useCallback(() => {
            if (!sampleContent.isShown()) {
                if (id === undefined) {
                    appRouter.backOrHome();
                } else {
                    appRouter.replace(RoutePath.ENCOUNTER, { encounterUuid: id });
                }

                return;
            }
            if (id !== undefined) {
                void state.load(id);
            }
        }, [id, state, sampleContent, appRouter]),
    );

    return (
        <ScreenLoadFrame load={load} onRetry={() => void state.retry()} onBack={() => state.goBack()}>
            {(view) => (
                <DraftScreen
                    view={view}
                    text={text}
                    onChangeText={(value) => state.setText(value)}
                    onCompare={() => state.openComparison()}
                    onBack={() => state.goBack()}
                />
            )}
        </ScreenLoadFrame>
    );
}

export default observer(EncounterNoteRoute);
