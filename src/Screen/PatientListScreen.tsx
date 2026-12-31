import { observer } from '@legendapp/state/react';
import { useFocusEffect } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { RoutePath } from '@/Navigation';
import { PatientListState } from '@/ViewModel/Patient/List/PatientListState';
import { PatientListLayout } from './Patient/PatientListLayout';

/** Patients tab: the recognised patients, reloaded on every focus. */
export const PatientListScreen = observer(function PatientListScreen(): React.JSX.Element {
    const appRouter = Container.get(AppRouter);
    const patientList = Container.get(PatientListState);

    useFocusEffect(
        useCallback(() => {
            void patientList.load();
        }, [patientList]),
    );

    return (
        <PatientListLayout
            patients={patientList.getVisiblePatients()}
            query={patientList.query$.get()}
            onQueryChange={(query) => patientList.query$.set(query)}
            onOpenPatient={(id) => appRouter.open(RoutePath.PATIENT, { patientUuid: id })}
        />
    );
});
