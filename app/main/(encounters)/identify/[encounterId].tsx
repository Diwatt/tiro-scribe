/**
 * Voice identification route – identify a provisional voice or name the first
 * subject; param: encounterId.
 */

import { observer } from '@legendapp/state/react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type React from 'react';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Container } from '@/Core/Container';
import { useLocalization } from '@/Localization';
import { VoiceIdentificationScreen } from '@/Screen/Encounter/Identify/VoiceIdentificationScreen';
import { LoadFailureScreen } from '@/Screen/LoadFailureScreen';
import { VoiceIdentificationState } from '@/State/Voice/VoiceIdentificationState';
import { PaperInk } from '@/theme/PaperInk';

const VoiceIdentificationRoute = observer(function VoiceIdentificationRoute(): React.JSX.Element {
    const { LL } = useLocalization();
    const router = useRouter();
    const { encounterId } = useLocalSearchParams<{ encounterId?: string }>();
    const state = Container.get(VoiceIdentificationState);
    const snapshot = state.snapshot$.get();

    useEffect(() => {
        if (encounterId === undefined) {
            return;
        }
        void state.load(encounterId);

        return () => state.dispose();
    }, [encounterId, state]);

    useEffect(() => {
        if (snapshot.isSettled) {
            router.replace('/main');
        }
    }, [snapshot.isSettled, router]);

    if (snapshot.isLoading || snapshot.isSettled) {
        return (
            <View style={STYLES.centered}>
                <ActivityIndicator size="large" color={PaperInk.PROGRESS} />
            </View>
        );
    }

    if (snapshot.error !== null) {
        return (
            <LoadFailureScreen
                message={LL.voiceIdentification.loadFailed()}
                onRetry={() => {
                    if (encounterId !== undefined) {
                        void state.load(encounterId);
                    }
                }}
                onBack={() => state.goBack()}
            />
        );
    }

    return (
        <VoiceIdentificationScreen
            encounterTitle={snapshot.encounterTitle}
            durationLabel={snapshot.durationLabel}
            summaryParagraphs={snapshot.summaryParagraphs}
            closestPatientName={snapshot.closestPatientName}
            pseudonym={snapshot.pseudonym}
            isProvisional={snapshot.isProvisional}
            isSelectorOpen={state.isSelectorOpen.get()}
            query={state.query.get()}
            patients={state.getAssignablePatients()}
            isNameZoneOpen={state.isNameZoneOpen.get()}
            proposals={state.proposals.get()}
            isGenerating={state.isGenerating.get()}
            selectedProposal={state.selectedProposal.get()}
            freeName={state.freeName.get()}
            chosenName={state.getChosenNameOf()}
            isBusy={state.isBusy.get()}
            error={state.error.get()}
            onBack={() => state.goBack()}
            onAssignToClosest={() => void state.assignToClosest()}
            onChooseOtherSubject={() => void state.openSelector()}
            onSelectSubject={(patientId) => void state.assignToPatient(patientId)}
            onCloseSubjectSelector={() => state.closeSelector()}
            onSubjectQueryChange={(nextQuery) => state.setQuery(nextQuery)}
            onOpenNameZone={() => void state.openNameZone()}
            onSelectProposal={(name) => state.selectProposal(name)}
            onFreeNameChange={(value) => state.setFreeName(value)}
            onRegenerateNames={() => void state.suggestNames()}
            onUseName={() => void state.useName()}
            onKeepPseudonym={() => state.keepPseudonym()}
        />
    );
});

export default VoiceIdentificationRoute;

const STYLES = StyleSheet.create({
    centered: { alignItems: 'center', backgroundColor: PaperInk.PAPER, flex: 1, justifyContent: 'center' },
});
