import { observer } from '@legendapp/state/react';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import type React from 'react';
import { useCallback } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Container } from '@/Core/Container';
import { useLocalization } from '@/Localization';
import { LoadFailureScreen } from '@/Screen/LoadFailureScreen';
import { PatientSheetScreen } from '@/Screen/Patient/PatientSheetScreen';
import { PatientSheetState } from '@/State/Patient/PatientSheetState';
import { PaperInk } from '@/theme/PaperInk';
import { PatientFormatter } from '@/ViewData';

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

    const lastEncounterPrefix = snapshot.isConfirmed ? '/main/encounter/' : '/main/analysis/';
    const lastEncounterPath = lastEncounterId === null ? null : `${lastEncounterPrefix}${lastEncounterId}`;
    const voiceHistoryPath = id === undefined ? null : `/main/voice-history/${id}`;
    const subjectSearchPath = id === undefined || snapshot.nbEncounters === 0 ? null : `/main/subject-search/${id}`;
    const identifyPath =
        snapshot.memorableLabel === null && lastEncounterId !== null ? `/main/identify/${lastEncounterId}` : null;

    return (
        <PatientSheetScreen
            name={snapshot.name}
            patientKey={id ?? snapshot.name}
            recognisedLabel={patientFormatter.getRecognisedLabel(snapshot.nbEncounters)}
            facts={snapshot.facts}
            lastAgo={snapshot.lastAgo}
            lastTitle={snapshot.lastTitle}
            lastSummary={snapshot.lastSummary}
            previous={snapshot.previous}
            onBack={() => router.back()}
            onOpenLast={lastEncounterPath === null ? undefined : () => router.push(lastEncounterPath)}
            onOpenEncounter={(encounterId) => router.push(`/main/encounter/${encounterId}`)}
            onOpenVoiceHistory={voiceHistoryPath === null ? undefined : () => router.push(voiceHistoryPath)}
            onOpenSubjectSearch={subjectSearchPath === null ? undefined : () => router.push(subjectSearchPath)}
            onName={identifyPath === null ? undefined : () => router.push(identifyPath)}
        />
    );
}

export default observer(PatientSheetRoute);

const STYLES = StyleSheet.create({
    centered: { alignItems: 'center', backgroundColor: PaperInk.PAPER, flex: 1, justifyContent: 'center' },
});
