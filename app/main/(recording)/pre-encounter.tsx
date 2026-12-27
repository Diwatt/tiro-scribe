/**
 * Pre-encounter sheet route – subject and phone checks before any capture starts.
 */

import { observer } from '@legendapp/state/react';
import { useFocusEffect } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { PreEncounterSheet } from '@/Screen/Encounter/Recording/PreEncounterSheet';
import { PreEncounterState } from '@/State/Encounter/PreEncounterState';

const PreEncounterRoute = observer(function PreEncounterRoute(): React.JSX.Element {
    const state = Container.get(PreEncounterState);
    const patients = state.patients.get();
    const selectedPatient = state.getSelectedPatient();

    useFocusEffect(
        useCallback(() => {
            void state.load();
        }, [state]),
    );

    return (
        <PreEncounterSheet
            isManual={state.isManual.get()}
            hasPatients={patients.length > 0}
            patient={selectedPatient ?? undefined}
            lastSummary={state.lastSummary.get() ?? undefined}
            checks={state.checks.get()}
            isSelectorOpen={state.isSelectorOpen.get()}
            patients={state.getVisiblePatients()}
            query={state.query.get()}
            onModeChange={(isManual) => state.setMode(isManual)}
            onChangePatient={() => state.openSelector()}
            onSelectPatient={(patientId) => void state.selectPatient(patientId)}
            onCloseSelector={() => state.closeSelector()}
            onQueryChange={(query) => state.setQuery(query)}
            onStart={() => state.start()}
            onClose={() => Container.get(AppRouter).back()}
        />
    );
});

export default PreEncounterRoute;
