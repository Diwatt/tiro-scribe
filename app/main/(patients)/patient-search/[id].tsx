import { observer } from '@legendapp/state/react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import type React from 'react';
import { useCallback, useEffect } from 'react';
import { Container } from '@/Core/Container';
import { PatientSearchScreen } from '@/Screen/PatientSearch/PatientSearchScreen';
import { ScreenLoadFrame } from '@/Screen/ScreenLoadFrame';
import { PatientSearchState } from '@/ViewModel/PatientSearch/PatientSearchState';

/**
 * Subject search route – find what was said in a subject's sessions; param: id.
 * The model is released on blur; the search itself lasts until the route leaves.
 */
function PatientSearchRoute(): React.JSX.Element {
    const { id } = useLocalSearchParams<{ id?: string }>();
    const state = Container.get(PatientSearchState);
    const load = state.view$.get();
    const query = state.query$.get();
    const selectedTab = state.selectedTab$.get();
    const isPassagesExpanded = state.isPassagesExpanded$.get();
    const isSearching = state.isSearching$.get();
    const synthesis = state.synthesis.getView();

    useEffect(() => () => state.close(), [state]);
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
        <ScreenLoadFrame load={load} onRetry={() => void state.retry()} onBack={() => state.goBack()}>
            {(view) => (
                <PatientSearchScreen
                    view={view}
                    query={query}
                    selectedTab={selectedTab}
                    isPassagesExpanded={isPassagesExpanded}
                    isSearching={isSearching}
                    synthesis={synthesis}
                    onChangeQuery={(text) => state.setQuery(text)}
                    onClear={() => state.clearSearch()}
                    onSearch={(text) => void state.search(text)}
                    onSelectTab={(tab) => state.selectTab(tab)}
                    onToggleExpanded={() => state.togglePassages()}
                    onOpenPassage={(passage) => state.openEncounterAt(passage.target.encounterId, passage.target.startMs)}
                    onSeePassages={(encounterId) => state.showEncounterPassages(encounterId)}
                    onLaunchSynthesis={() => void state.synthesis.launch()}
                    onCancelSynthesis={() => state.synthesis.cancel()}
                    onUseSummaries={() => void state.synthesis.preferSummaries()}
                    onOpenSource={(source) => state.openSource(source)}
                    onOpenModels={() => state.openModels()}
                    onRetry={() => void state.retry()}
                    onBack={() => state.goBack()}
                />
            )}
        </ScreenLoadFrame>
    );
}

export default observer(PatientSearchRoute);
