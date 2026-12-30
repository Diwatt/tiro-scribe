import { observer } from '@legendapp/state/react';
import { useFocusEffect } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { Routes } from '@/Navigation';
import { PatientListState } from '@/ViewModel/Patient/List/PatientListState';
import { PatientListScreen } from './Patient/PatientListScreen';

/** Patients tab: the recognised patients, reloaded on every focus. */
export const PatientTabScreen = observer(function PatientTabScreen(): React.JSX.Element {
    const appRouter = Container.get(AppRouter);
    const patientList = Container.get(PatientListState);

    useFocusEffect(
        useCallback(() => {
            void patientList.load();
        }, [patientList]),
    );

    return (
        <PatientListScreen
            patients={patientList.getVisiblePatients()}
            query={patientList.query$.get()}
            onQueryChange={(query) => patientList.query$.set(query)}
            onOpenPatient={(id) => appRouter.open(Routes.PATIENT, { patientUuid: id })}
        />
    );
});
