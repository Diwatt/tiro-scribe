/**
 * Pre-encounter sheet route – subject and phone checks before any capture starts.
 */

import { observer } from '@legendapp/state/react';
import { useFocusEffect } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { Container } from '@/Core/Container';
import { PreEncounterSheet } from '@/Screen/Encounter/Recording/PreEncounterSheet';
import { PreEncounterState } from '@/ViewModel/Encounter/Recording/PreEncounterState';

const PreEncounterRoute = observer(function PreEncounterRoute(): React.JSX.Element {
    const state = Container.get(PreEncounterState);
    const view = state.view$.get();

    useFocusEffect(
        useCallback(() => {
            void state.load();
        }, [state]),
    );

    return (
        <PreEncounterSheet
            isManual={view.isManual}
            hasPatients={view.hasPatients}
            patient={view.patient ?? undefined}
            lastSummary={view.lastSummary ?? undefined}
            checks={view.checks}
            isSelectorOpen={view.isSelectorOpen}
            patients={view.patients}
            query={view.query}
            onModeChange={(isManual) => state.setMode(isManual)}
            onChangePatient={() => state.openSelector()}
            onSelectPatient={(patientId) => void state.selectPatient(patientId)}
            onCloseSelector={() => state.closeSelector()}
            onQueryChange={(query) => state.setQuery(query)}
            onStart={() => state.start()}
            onClose={() => state.goBack()}
        />
    );
});

export default PreEncounterRoute;
