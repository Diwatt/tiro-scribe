import { observer } from '@legendapp/state/react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { Container } from '@/Core/Container';
import { ScreenLoadFrame } from '@/Screen/ScreenLoadFrame';
import { PatientSheetScreen } from '@/Screen/Patient/PatientSheetScreen';
import { PatientSheetState } from '@/ViewModel/Patient/Sheet/PatientSheetState';

/**
 * Patient sheet route – one patient's encounters; param: id.
 */
function PatientSheetRoute(): React.JSX.Element {
    const { id } = useLocalSearchParams<{ id?: string }>();
    const patientSheet = Container.get(PatientSheetState);
    const load = patientSheet.view$.get();

    useFocusEffect(
        useCallback(() => {
            if (id !== undefined) {
                void patientSheet.load(id);
            }
        }, [id, patientSheet]),
    );

    return (
        <ScreenLoadFrame
            load={load}
            onRetry={() => void patientSheet.retry()}
            onBack={() => patientSheet.goBack()}
        >
            {(view) => (
                <PatientSheetScreen
                    name={view.identity.name}
                    patientInitial={view.identity.patientInitial}
                    patientKey={view.identity.patientUuid}
                    recognisedLabel={view.identity.recognisedLabel}
                    facts={view.facts}
                    lastAgo={view.last.ago}
                    lastTitle={view.last.title}
                    lastSummary={view.last.summary}
                    previous={view.previous}
                    onBack={() => patientSheet.goBack()}
                    onOpenLast={view.hasLastEncounter() ? () => patientSheet.openLastEncounter() : undefined}
                    onOpenEncounter={(encounterId) => patientSheet.openEncounter(encounterId)}
                    onOpenVoiceHistory={() => patientSheet.openVoiceHistory()}
                    onOpenPatientSearch={view.hasEncounters() ? () => patientSheet.openPatientSearch() : undefined}
                    onName={view.canName() ? () => patientSheet.openName() : undefined}
                />
            )}
        </ScreenLoadFrame>
    );
}

export default observer(PatientSheetRoute);
