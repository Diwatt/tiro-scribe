/**
 * Patient sheet route – one patient's encounters; param: id.
 */

import { observer } from '@legendapp/state/react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type React from 'react';
import { useEffect } from 'react';
import { Container } from '@/Core/Container';
import { PatientSheetScreen } from '@/Screen/Patient/PatientSheetScreen';
import { PatientSheetState } from '@/State/PatientSheetState';

function PatientSheetRoute(): React.JSX.Element {
    const router = useRouter();
    const { id } = useLocalSearchParams<{ id?: string }>();
    const patientSheet = Container.get(PatientSheetState);
    const snapshot = patientSheet.snapshot$.get();
    const lastEncounterId = snapshot.lastEncounterId;

    // Route-level navigation IO (not business logic): load the sheet of the routed id.
    useEffect(() => {
        if (id !== undefined) {
            void patientSheet.load(id);
        }
    }, [id, patientSheet]);

    return (
        <PatientSheetScreen
            name={snapshot.name}
            nbEncounters={snapshot.nbEncounters}
            facts={snapshot.facts}
            lastAgo={snapshot.lastAgo}
            lastTitle={snapshot.lastTitle}
            previous={snapshot.previous}
            onBack={() => router.back()}
            onOpenLast={lastEncounterId === null ? undefined : () => router.push(`/main/encounter/${lastEncounterId}`)}
            onOpenEncounter={(encounterId) => router.push(`/main/encounter/${encounterId}`)}
        />
    );
}

export default observer(PatientSheetRoute);
