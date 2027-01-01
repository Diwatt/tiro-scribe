import { observer } from '@legendapp/state/react';
import { useLocalSearchParams } from 'expo-router';
import type React from 'react';
import { useEffect } from 'react';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { RoutePath } from '@/Navigation';
import { ComparisonScreen } from '@/Screen/Encounter/Note/ComparisonScreen';
import { ScreenLoadFrame } from '@/Screen/ScreenLoadFrame';
import { ComparisonState } from '@/ViewModel/Encounter/Note/ComparisonState';
import { SampleContent } from '@/ViewModel/Preview/SampleContent';

/** Notes comparison route – the notes of one encounter next to its transcript; param: id. */
function NoteComparisonRoute(): React.JSX.Element {
    const { id } = useLocalSearchParams<{ id?: string }>();
    const state = Container.get(ComparisonState);
    const sampleContent = Container.get(SampleContent);
    const appRouter = Container.get(AppRouter);
    const load = state.view$.get();
    useEffect(() => {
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

        return () => state.dispose();
    }, [id, state, sampleContent, appRouter]);

    return (
        <ScreenLoadFrame load={load} onRetry={() => void state.retry()} onBack={() => state.goBack()}>
            {(view) => (
                <ComparisonScreen
                    view={view}
                    onOpen={(startMs) => state.openEncounterAt(startMs)}
                    onAdd={(startMs) => void state.addToNotes(startMs)}
                    onRetry={() => void state.retry()}
                    onBack={() => state.goBack()}
                />
            )}
        </ScreenLoadFrame>
    );
}

export default observer(NoteComparisonRoute);
