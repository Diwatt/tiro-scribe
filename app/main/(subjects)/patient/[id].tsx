import { observer } from '@legendapp/state/react';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Container } from '@/Core/Container';
import { useLocalization } from '@/Localization';
import { PatientFormatter } from '@/ViewData';
import { LoadFailureScreen } from '@/Screen/LoadFailureScreen';
import { PatientSheetScreen } from '@/Screen/Patient/PatientSheetScreen';
import { PatientSheetState } from '@/State/Patient/PatientSheetState';
import { PaperInk } from '@/theme/PaperInk';

/**
 * Patient sheet route – one patient's encounters; param: id.
 */
function PatientSheetRoute(): React.JSX.Element {
    const router = useRouter();
    const { LL } = useLocalization();
    const { id } = useLocalSearchParams<{ id?: string }>();
    const patientSheet = Container.get(PatientSheetState);
    const patientFormatter = Container.get(PatientFormatter);
    const snapshot = patientSheet.snapshot$.get();
    const lastEncounterId = snapshot.lastEncounterId;

    useFocusEffect(
        useCallback(() => {
            if (id !== undefined) {
                void patientSheet.load(id);
            }
        }, [id, patientSheet]),
    );

    if (snapshot.isLoading) {
        return (
            <View style={STYLES.centered}>
                <ActivityIndicator size="large" color={PaperInk.PROGRESS} />
            </View>
        );
    }

    if (snapshot.error !== null) {
        return (
            <LoadFailureScreen
                message={LL.patientSheet.loadFailed()}
                onRetry={() => {
                    if (id !== undefined) {
                        void patientSheet.load(id);
                    }
                }}
                onBack={() => router.back()}
            />
        );
    }

    return (
        <PatientSheetScreen
            name={snapshot.name}
            patientKey={id ?? snapshot.name}
            recognisedLabel={patientFormatter.getRecognisedLabelOf(snapshot.nbEncounters)}
            facts={snapshot.facts}
            lastAgo={snapshot.lastAgo}
            lastTitle={snapshot.lastTitle}
            lastSummary={snapshot.lastSummary}
            previous={snapshot.previous}
            onBack={() => router.back()}
            onOpenLast={
                lastEncounterId === null
                    ? undefined
                    : () =>
                          router.push(
                              snapshot.isConfirmed
                                  ? `/main/encounter/${lastEncounterId}`
                                  : `/main/analysis/${lastEncounterId}`,
                          )
            }
            onOpenEncounter={(encounterId) => router.push(`/main/encounter/${encounterId}`)}
            onOpenVoiceHistory={id === undefined ? undefined : () => router.push(`/main/voice-history/${id}`)}
            onName={
                snapshot.memorableLabel === null && lastEncounterId !== null
                    ? () => router.push(`/main/identify/${lastEncounterId}`)
                    : undefined
            }
        />
    );
}

export default observer(PatientSheetRoute);

const STYLES = StyleSheet.create({
    centered: { alignItems: 'center', backgroundColor: PaperInk.PAPER, flex: 1, justifyContent: 'center' },
});
