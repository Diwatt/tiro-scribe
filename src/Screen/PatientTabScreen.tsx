import { observer } from '@legendapp/state/react';
import { useFocusEffect, useRouter } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { Container } from '@/Core/Container';
import { PatientListState } from '@/State/Patient/PatientListState';
import { PatientListScreen } from './Patient/PatientListScreen';

/** Patients tab: the recognised patients, reloaded on every focus. */
export const PatientTabScreen = observer(function PatientTabScreen(): React.JSX.Element {
    const router = useRouter();
    const patientList = Container.get(PatientListState);

    useFocusEffect(
        useCallback(() => {
            void patientList.load();
        }, [patientList]),
    );

    return (
        <PatientListScreen
            patients={patientList.getVisiblePatients()}
            query={patientList.query.get()}
            onQueryChange={(query) => patientList.query.set(query)}
            onOpenPatient={(id) => router.push(`/main/patient/${id}`)}
        />
    );
});
