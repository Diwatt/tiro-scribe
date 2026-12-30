import { observer } from '@legendapp/state/react';
import { useLocalSearchParams } from 'expo-router';
import type React from 'react';
import { useEffect } from 'react';
import { Container } from '@/Core/Container';
import { AnalysisScreen } from '@/Screen/Encounter/Detail/AnalysisScreen';
import { ScreenLoadFrame } from '@/Screen/ScreenLoadFrame';
import { EncounterAnalysisState } from '@/ViewModel/Encounter/Analysis/EncounterAnalysisState';

/**
 * Analysis follow-up route – read-only progress of one pending encounter and the
 * new-voice confirmation when a provisional subject waits; param: id.
 */
function EncounterAnalysisRoute(): React.JSX.Element {
    const { id } = useLocalSearchParams<{ id?: string }>();
    const state = Container.get(EncounterAnalysisState);
    const load = state.view$.get();
    const isSelectorOpen = state.isSelectorOpen$.get();
    const query = state.query$.get();
    const patients = state.getAssignablePatients();

    useEffect(() => {
        if (id === undefined) {
            return;
        }
        void state.load(id);

        return () => state.dispose();
    }, [id, state]);

    return (
        <ScreenLoadFrame load={load} onRetry={() => void state.retry()} onBack={() => state.goBack()}>
            {(view) => (
                <AnalysisScreen
                    encounterLabel={view.encounterLabel}
                    stages={view.stages}
                    status={view.status}
                    subjectConfirmation={view.subjectConfirmation}
                    isReadable={view.isReadable}
                    onReadTranscript={() => state.openTranscript()}
                    isSelectorOpen={isSelectorOpen}
                    query={query}
                    patients={patients}
                    onBack={() => state.goBack()}
                    onConfirmAsNewSubject={() => void state.confirmAsNewSubject()}
                    onAssignToClosest={() => void state.assignToSuggestedPatient()}
                    onChooseOtherSubject={() => void state.openSelector()}
                    onIdentify={() => state.openIdentification()}
                    onSelectSubject={(patientId) => void state.assignToPatient(patientId)}
                    onCloseSubjectSelector={() => state.closeSelector()}
                    onSubjectQueryChange={(nextQuery) => state.setQuery(nextQuery)}
                />
            )}
        </ScreenLoadFrame>
    );
}

export default observer(EncounterAnalysisRoute);
